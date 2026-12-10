import uuid

import structlog
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.access import ensure_branch_staff
from app.auth.keycloak import CurrentUser
from app.cache import ResultCache
from app.errors import ConflictError, ForbiddenError
from app.events.outbox import add_event
from app.events.payloads import ExamResultsPublished
from app.models import MockExam
from app.models.base import utcnow
from app.models.enums import ExamStatus, Role
from app.repositories import catalog as catalog_repo
from app.repositories import exams as exams_repo
from app.repositories import imports as imports_repo
from app.repositories import results as results_repo
from app.schemas.exams import MockExamCreate, MockExamUpdate
from app.services import weak_topic_service

logger = structlog.get_logger(__name__)

# Answer key uploaded and results not yet published: optical files are accepted.
IMPORTABLE_STATUSES = frozenset({ExamStatus.KEY_READY, ExamStatus.PROCESSED})


def ensure_code_free(
    session: Session, branch_id: uuid.UUID, code: str, *, exam_id: uuid.UUID | None = None
) -> None:
    statement = select(MockExam.id).where(MockExam.branch_id == branch_id, MockExam.code == code)
    if exam_id is not None:
        statement = statement.where(MockExam.id != exam_id)
    if session.scalar(statement) is not None:
        raise ConflictError(
            "EXAM_CODE_TAKEN", "Another exam of the branch has this code", branch_id=str(branch_id)
        )


# Burada exam create etmek icin rol yetkilendirmesi isteniyor da buna gerek var mı emin değilim
# ilerde exam i direkt bir tablodan çekmek veya görüntü isleme ile alma ihtimalimiz olabilir
def create_mock_exam(session: Session, user: CurrentUser, request: MockExamCreate) -> MockExam:
    """Creates a mock exam in DRAFT status for the user's branch; the answer key comes next."""
    ensure_branch_staff(user, request.branch_id)
    catalog_repo.get_exam_type(session, request.exam_type_id)
    if request.code is not None:
        ensure_code_free(session, request.branch_id, request.code)
    exam = MockExam(
        exam_type_id=request.exam_type_id,
        name=request.name,
        publisher=request.publisher,
        exam_date=request.exam_date,
        branch_id=request.branch_id,
        scoring_source=request.scoring_source,
        status=ExamStatus.DRAFT,
        created_by=user.id,
        scan_deadline=request.scan_deadline,
    )
    if request.code is not None:
        exam.code = request.code
    session.add(exam)
    session.commit()
    logger.info(
        "mock_exam.created",
        mock_exam_id=str(exam.id),
        branch_id=str(exam.branch_id),
        scoring_source=exam.scoring_source.value,
    )
    return exam


def update_mock_exam(
    session: Session, user: CurrentUser, mock_exam_id: uuid.UUID, request: MockExamUpdate
) -> MockExam:
    """Changes the exam code and/or the scan deadline (only the fields sent).

    A published exam takes no more sheets, so neither field can change after publishing. Moving the
    deadline to the past closes scanning; that is also how an admin publishes earlier.
    """
    exam = get_for_staff(session, user, mock_exam_id, for_update=True)
    if exam.status == ExamStatus.PUBLISHED:
        raise ConflictError(
            "EXAM_ALREADY_PUBLISHED",
            "Results are published; the exam can no longer change",
            mock_exam_id=str(exam.id),
        )
    fields = request.model_fields_set
    if "code" in fields:
        if request.code is None:
            raise ConflictError("EXAM_CODE_REQUIRED", "An exam always has a code", mock_exam_id=str(exam.id))
        ensure_code_free(session, exam.branch_id, request.code, exam_id=exam.id)
        exam.code = request.code
    if "scan_deadline" in fields:
        exam.scan_deadline = request.scan_deadline
    session.commit()
    logger.info(
        "mock_exam.updated",
        mock_exam_id=str(exam.id),
        fields=sorted(fields),
        scan_deadline=exam.scan_deadline.isoformat() if exam.scan_deadline else None,
        updated_by=str(user.id),
    )
    return exam


def list_scannable(session: Session, user: CurrentUser, branch_id: uuid.UUID | None) -> list[MockExam]:
    """Exams of the caller's branch a student can scan the answer sheet for now.

    Answer key uploaded, results not published and the scan deadline ahead; soonest deadline first.
    Students, teachers and admins see their own branch; a super-admin names the branch.
    """
    if user.has_any_role(Role.SUPER_ADMIN):
        if branch_id is None:
            raise ForbiddenError("BRANCH_REQUIRED", "A super-admin must name the branch (branchId)")
        target = branch_id
    else:
        if user.branch_id is None:
            raise ForbiddenError("BRANCH_CLAIM_MISSING", "Token carries no branch_id claim")
        if branch_id is not None and branch_id != user.branch_id:
            raise ForbiddenError(
                "BRANCH_NOT_ALLOWED", "The resource belongs to another branch", branch_id=str(branch_id)
            )
        target = user.branch_id
    return list(
        session.scalars(
            select(MockExam)
            .where(
                MockExam.branch_id == target,
                MockExam.status.in_(IMPORTABLE_STATUSES),
                MockExam.scan_deadline > utcnow(),
            )
            .order_by(MockExam.scan_deadline, MockExam.name)
        )
    )


def list_mock_exams(
    session: Session, user: CurrentUser, branch_id: uuid.UUID, status: ExamStatus | None
) -> list[MockExam]:
    """Lists the exams of a branch, newest first, optionally filtered by status."""
    ensure_branch_staff(user, branch_id)
    statement = select(MockExam).where(MockExam.branch_id == branch_id)
    if status is not None:
        statement = statement.where(MockExam.status == status)
    return list(session.scalars(statement.order_by(MockExam.exam_date.desc(), MockExam.created_at.desc())))


def get_for_staff(
    session: Session, user: CurrentUser, mock_exam_id: uuid.UUID, *, for_update: bool = False
) -> MockExam:
    """Loads an exam and checks that the user is a teacher or admin of its branch.

    for_update=True locks the exam row until commit; every operation that rewrites results uses it.
    """
    exam = exams_repo.get_mock_exam(session, mock_exam_id, for_update=for_update)
    ensure_branch_staff(user, exam.branch_id)
    return exam


def publish(
    session: Session,
    user: CurrentUser,
    mock_exam_id: uuid.UUID,
    cache: ResultCache,
    before_deadline: bool = False,
) -> MockExam:
    """Announces the results of a PROCESSED exam.

    Refused while an import job is open, and while the scan deadline is ahead unless a super-admin
    confirms publishing early (before_deadline): scanning then ends for the exam. Sets PUBLISHED,
    writes ExamResultsPublished to the outbox, recomputes the students' weak topics and clears the
    cached reports.
    """
    exam = get_for_staff(session, user, mock_exam_id, for_update=True)
    if exam.status == ExamStatus.PUBLISHED:
        raise ConflictError(
            "EXAM_ALREADY_PUBLISHED", "Results are already published", mock_exam_id=str(exam.id)
        )
    if exam.status != ExamStatus.PROCESSED:
        raise ConflictError(
            "EXAM_NOT_PROCESSED",
            "Results can be published after an optical file is processed",
            mock_exam_id=str(exam.id),
            status=exam.status.value,
        )
    # Publishing ends scanning; a student still allowed to scan would be left out of the results.
    deadline_ahead = exam.scan_deadline is not None and exam.scan_deadline > utcnow()
    if deadline_ahead and not (before_deadline and user.has_any_role(Role.SUPER_ADMIN)):
        raise ConflictError(
            "SCAN_DEADLINE_NOT_PASSED",
            "Students can still scan their sheets; only a super-admin may publish before the deadline",
            mock_exam_id=str(exam.id),
            scan_deadline=exam.scan_deadline.isoformat(),
            before_deadline=before_deadline,
        )
    if imports_repo.has_open_jobs(session, exam.id):
        raise ConflictError(
            "IMPORT_IN_PROGRESS",
            "Optical files of this exam are still waiting or being processed",
            mock_exam_id=str(exam.id),
        )
    student_ids = sorted(results_repo.existing_student_ids(session, exam.id))
    if not student_ids:
        raise ConflictError(
            "EXAM_HAS_NO_RESULTS", "No optical row was matched to a student yet", mock_exam_id=str(exam.id)
        )

    exam.status = ExamStatus.PUBLISHED
    exam_type = catalog_repo.get_exam_type(session, exam.exam_type_id)
    add_event(
        session,
        ExamResultsPublished(
            mock_exam_id=exam.id,
            branch_id=exam.branch_id,
            exam_type_code=exam_type.code,
            student_ids=student_ids,
            mock_exam_name=exam.name,
            exam_date=exam.exam_date,
        ),
    )
    weak_topic_service.recompute_for_students(session, exam.branch_id, student_ids)
    session.commit()
    cache.invalidate_exam(exam.id, exam.exam_type_id, student_ids)
    logger.info(
        "mock_exam.published",
        mock_exam_id=str(exam.id),
        students=len(student_ids),
        published_by=str(user.id),
        before_deadline=deadline_ahead,
    )
    return exam
