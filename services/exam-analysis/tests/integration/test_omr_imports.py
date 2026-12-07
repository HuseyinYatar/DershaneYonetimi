"""Phone scans: exam code and scan deadline, the scannable list, OmrResultReady, reading the result from
the file service with retries, and the publish lock."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.events.handlers import EventHandlers
from app.events.payloads import EventEnvelope
from app.models import ImportJob
from app.models.base import utcnow
from app.models.enums import ImportSource, JobStatus
from app.repositories import imports as imports_repo
from app.services.import_processor import ImportProcessor
from app.storage.file_storage import InMemoryFileStorage

pytestmark = pytest.mark.integration

API = "/api/v1"


def iso(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def create_exam(client, actors, catalog, **extra) -> dict:
    response = client.post(
        f"{API}/mock-exams",
        headers=actors.admin,
        json={
            "examTypeId": str(catalog.exam_type_id),
            "name": "Deneme 1",
            "examDate": "2026-12-01",
            "branchId": str(actors.branch_id),
            "scoringSource": "INSTITUTIONAL",
            **extra,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def load_key(client, actors, catalog, exam_id: str) -> None:
    response = client.put(
        f"{API}/mock-exams/{exam_id}/answer-key", headers=actors.admin, json={"items": catalog.answer_key()}
    )
    assert response.status_code == 200, response.text


def add_students(client, actors, students: dict[str, uuid.UUID]) -> None:
    response = client.put(
        f"{API}/admin/student-replicas",
        headers=actors.admin,
        json={
            "students": [
                {
                    "studentId": str(student_id),
                    "studentNo": number,
                    "branchId": str(actors.branch_id),
                    "classId": str(uuid.uuid4()),
                    "fullName": "Öğrenci",
                }
                for number, student_id in students.items()
            ]
        },
    )
    assert response.status_code == 200, response.text


def omr_event(exam_id: str, student_id: uuid.UUID, file_id: uuid.UUID, scanned_at: datetime) -> EventEnvelope:
    return EventEnvelope(
        event_id=uuid.uuid4(),
        event_type="OmrResultReady",
        occurred_at=utcnow(),
        source="omr",
        data={
            "mockExamId": exam_id,
            "studentId": str(student_id),
            "resultFileId": str(file_id),
            "scannedAt": iso(scanned_at),
        },
    )


def deliver(session_factory, event: EventEnvelope) -> None:
    """What the consumer does for one message: handler and commit in one transaction."""
    with session_factory() as session:
        EventHandlers("test-fwf").handle(session, event)
        session.commit()


def jobs(session_factory) -> list[ImportJob]:
    with session_factory() as session:
        return list(session.scalars(select(ImportJob).order_by(ImportJob.created_at)))


class TestExamCodeAndDeadline:
    def test_code_is_generated_or_taken_upper_case_and_unique_in_the_branch(
        self, client, actors, catalog
    ) -> None:
        generated = create_exam(client, actors, catalog)
        assert len(generated["code"]) == 8
        assert generated["scanDeadline"] is None

        given = create_exam(client, actors, catalog, code="tyt-3")
        assert given["code"] == "TYT-3"

        taken = client.post(
            f"{API}/mock-exams",
            headers=actors.admin,
            json={
                "examTypeId": str(catalog.exam_type_id),
                "name": "Deneme 2",
                "examDate": "2026-12-01",
                "branchId": str(actors.branch_id),
                "scoringSource": "INSTITUTIONAL",
                "code": "TYT-3",
            },
        )
        assert (taken.status_code, taken.json()["code"]) == (409, "EXAM_CODE_TAKEN")

        invalid = client.patch(
            f"{API}/mock-exams/{generated['id']}", headers=actors.admin, json={"code": "a b"}
        )
        assert invalid.status_code == 422

    def test_admin_patches_only_the_fields_sent(self, client, actors, catalog) -> None:
        exam = create_exam(client, actors, catalog, code="A1")
        deadline = utcnow() + timedelta(days=2)

        patched = client.patch(
            f"{API}/mock-exams/{exam['id']}", headers=actors.admin, json={"scanDeadline": iso(deadline)}
        )
        assert patched.status_code == 200, patched.text
        assert patched.json()["code"] == "A1"
        assert datetime.fromisoformat(patched.json()["scanDeadline"]) == deadline

        renamed = client.patch(f"{API}/mock-exams/{exam['id']}", headers=actors.admin, json={"code": "b2"})
        assert renamed.json()["code"] == "B2"
        assert renamed.json()["scanDeadline"] is not None

        closed = client.patch(
            f"{API}/mock-exams/{exam['id']}", headers=actors.admin, json={"scanDeadline": None}
        )
        assert closed.json()["scanDeadline"] is None

        no_code = client.patch(f"{API}/mock-exams/{exam['id']}", headers=actors.admin, json={"code": None})
        assert (no_code.status_code, no_code.json()["code"]) == (409, "EXAM_CODE_REQUIRED")

        teacher = client.patch(f"{API}/mock-exams/{exam['id']}", headers=actors.teacher, json={"code": "C3"})
        assert teacher.status_code == 403

    def test_scannable_lists_exams_with_a_key_and_a_deadline_ahead(
        self, client, actors, catalog, make_token
    ) -> None:
        future = iso(utcnow() + timedelta(days=1))
        open_exam = create_exam(client, actors, catalog, code="OPEN", scanDeadline=future)
        load_key(client, actors, catalog, open_exam["id"])
        create_exam(client, actors, catalog, code="NOKEY", scanDeadline=future)  # still DRAFT
        expired = create_exam(
            client, actors, catalog, code="LATE", scanDeadline=iso(utcnow() - timedelta(hours=1))
        )
        load_key(client, actors, catalog, expired["id"])
        no_deadline = create_exam(client, actors, catalog, code="NODATE")
        load_key(client, actors, catalog, no_deadline["id"])

        student = {
            "Authorization": "Bearer "
            + make_token(sub=uuid.uuid4(), roles=["student"], branch_id=actors.branch_id)
        }
        response = client.get(f"{API}/mock-exams/scannable", headers=student)
        assert response.status_code == 200, response.text
        assert [exam["code"] for exam in response.json()] == ["OPEN"]
        assert set(response.json()[0]) == {"id", "code", "name", "examTypeId", "examDate", "scanDeadline"}

        other_branch = client.get(
            f"{API}/mock-exams/scannable", headers=student, params={"branchId": str(uuid.uuid4())}
        )
        assert (other_branch.status_code, other_branch.json()["code"]) == (403, "BRANCH_NOT_ALLOWED")

        without_branch = client.get(f"{API}/mock-exams/scannable", headers=actors.super_admin)
        assert (without_branch.status_code, without_branch.json()["code"]) == (403, "BRANCH_REQUIRED")
        named = client.get(
            f"{API}/mock-exams/scannable",
            headers=actors.super_admin,
            params={"branchId": str(actors.branch_id)},
        )
        assert [exam["code"] for exam in named.json()] == ["OPEN"]


class TestOmrResultReady:
    @pytest.fixture
    def exam(self, client, actors, catalog) -> dict:
        exam = create_exam(client, actors, catalog, scanDeadline=iso(utcnow() + timedelta(days=1)))
        load_key(client, actors, catalog, exam["id"])
        return exam

    def test_queues_one_omr_job_per_file(self, session_factory, exam) -> None:
        file_id = uuid.uuid4()
        student_id = uuid.uuid4()

        deliver(session_factory, omr_event(exam["id"], student_id, file_id, utcnow()))
        # The optical reading service published the same file again under a new event id.
        deliver(session_factory, omr_event(exam["id"], student_id, file_id, utcnow()))

        [job] = jobs(session_factory)
        assert (job.source, job.status, job.file_id, job.requested_by) == (
            ImportSource.OMR,
            JobStatus.QUEUED,
            file_id,
            student_id,
        )

    @pytest.mark.parametrize(
        "case", ["deadline_passed", "not_scannable", "exam_not_importable", "exam_not_found"]
    )
    def test_events_the_exam_cannot_accept_are_skipped(
        self, client, actors, catalog, session_factory, exam, case, caplog
    ) -> None:
        exam_id, scanned_at = exam["id"], utcnow()
        if case == "deadline_passed":
            scanned_at = utcnow() + timedelta(days=2)
        elif case == "not_scannable":
            client.patch(f"{API}/mock-exams/{exam_id}", headers=actors.admin, json={"scanDeadline": None})
        elif case == "exam_not_importable":
            exam_id = create_exam(client, actors, catalog, scanDeadline=iso(utcnow() + timedelta(days=1)))[
                "id"
            ]
        else:
            exam_id = str(uuid.uuid4())

        deliver(session_factory, omr_event(exam_id, uuid.uuid4(), uuid.uuid4(), scanned_at))

        assert jobs(session_factory) == []
        assert any(case in str(record.msg) for record in caplog.records)

    def test_student_of_another_branch_is_skipped(
        self, client, actors, session_factory, exam, make_token
    ) -> None:
        student_id = uuid.uuid4()
        other_admin = {
            "Authorization": "Bearer " + make_token(sub=uuid.uuid4(), roles=["admin", "super-admin"])
        }
        response = client.put(
            f"{API}/admin/student-replicas",
            headers=other_admin,
            json={
                "students": [
                    {
                        "studentId": str(student_id),
                        "studentNo": "ST8001",
                        "branchId": str(uuid.uuid4()),
                        "classId": str(uuid.uuid4()),
                        "fullName": "Öğrenci",
                    }
                ]
            },
        )
        assert response.status_code == 200, response.text

        deliver(session_factory, omr_event(exam["id"], student_id, uuid.uuid4(), utcnow()))

        assert jobs(session_factory) == []


class TestOmrImportJob:
    def test_worker_reads_the_result_from_the_file_service(
        self, client, actors, catalog, session_factory, storage, cache
    ) -> None:
        ali = uuid.uuid4()
        add_students(client, actors, {"ST7001": ali})
        exam = create_exam(client, actors, catalog, scanDeadline=iso(utcnow() + timedelta(days=1)))
        load_key(client, actors, catalog, exam["id"])
        file_service = InMemoryFileStorage()
        file_id = uuid.uuid4()
        file_service.put(file_id, b"ST7001AABCDEA\n", "text/plain")
        deliver(session_factory, omr_event(exam["id"], ali, file_id, utcnow()))

        processor = ImportProcessor(session_factory, storage, cache, omr_reader=file_service)
        assert processor.process_next() is True

        [job] = jobs(session_factory)
        assert (job.status, job.succeeded_rows) == (JobStatus.COMPLETED, 1)
        results = client.get(f"{API}/mock-exams/{exam['id']}/results", headers=actors.teacher).json()
        assert [row["studentId"] for row in results] == [str(ali)]

    def test_unreachable_file_service_is_retried_then_fails(
        self, client, actors, catalog, session_factory, storage, cache
    ) -> None:
        exam = create_exam(client, actors, catalog, scanDeadline=iso(utcnow() + timedelta(days=1)))
        load_key(client, actors, catalog, exam["id"])
        deliver(session_factory, omr_event(exam["id"], uuid.uuid4(), uuid.uuid4(), utcnow()))
        # No omr_reader: FILE_SERVICE_URL not set, handled like an unreachable file service.
        processor = ImportProcessor(session_factory, storage, cache, retry_delays_seconds=[60, 300])

        assert processor.process_next() is True
        [job] = jobs(session_factory)
        assert (job.status, job.attempts) == (JobStatus.QUEUED, 1)
        assert job.next_attempt_at > utcnow() + timedelta(seconds=50)
        # Waiting for its next try: the worker does not take it now.
        assert processor.process_next() is False

        for attempts in (2, 3):
            with session_factory() as session:
                session.get(ImportJob, job.id).next_attempt_at = utcnow() - timedelta(seconds=1)
                session.commit()
            assert processor.process_next() is True
            [job] = jobs(session_factory)
            assert job.attempts == attempts

        assert job.status == JobStatus.FAILED
        assert "FILE_SERVICE_URL" in job.error_message
        api_job = client.get(f"{API}/import-jobs/{job.id}", headers=actors.admin).json()
        assert (api_job["attempts"], api_job["status"]) == (3, "FAILED")


class TestPublishLock:
    def test_super_admin_publishes_before_the_deadline_after_confirming(
        self, client, actors, catalog, session_factory, storage, cache
    ) -> None:
        ali = uuid.uuid4()
        add_students(client, actors, {"ST7101": ali})
        exam = create_exam(client, actors, catalog, scanDeadline=iso(utcnow() + timedelta(days=1)))
        exam_id = exam["id"]
        load_key(client, actors, catalog, exam_id)
        file_service = InMemoryFileStorage()
        file_id = uuid.uuid4()
        file_service.put(file_id, b"ST7101AABCDEA\n", "text/plain")
        deliver(session_factory, omr_event(exam_id, ali, file_id, utcnow()))
        assert (
            ImportProcessor(session_factory, storage, cache, omr_reader=file_service).process_next() is True
        )
        publish = f"{API}/mock-exams/{exam_id}/publish"

        unconfirmed = client.post(publish, headers=actors.super_admin)
        assert (unconfirmed.status_code, unconfirmed.json()["code"]) == (409, "SCAN_DEADLINE_NOT_PASSED")
        confirmed = client.post(publish, headers=actors.super_admin, params={"beforeDeadline": "true"})
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["status"] == "PUBLISHED"
        # Published exams leave the scannable list, so no student can upload a sheet any more.
        scannable = client.get(
            f"{API}/mock-exams/scannable", headers=actors.super_admin, params={"branchId": exam["branchId"]}
        )
        assert exam_id not in [item["id"] for item in scannable.json()]

    def test_publishing_waits_for_the_deadline_and_open_jobs(
        self, client, actors, catalog, session_factory, storage, cache
    ) -> None:
        ali = uuid.uuid4()
        add_students(client, actors, {"ST7001": ali})
        exam = create_exam(client, actors, catalog, scanDeadline=iso(utcnow() + timedelta(days=1)))
        exam_id = exam["id"]
        load_key(client, actors, catalog, exam_id)
        file_service = InMemoryFileStorage()
        file_id = uuid.uuid4()
        file_service.put(file_id, b"ST7001AABCDEA\n", "text/plain")
        deliver(session_factory, omr_event(exam_id, ali, file_id, utcnow()))
        processor = ImportProcessor(session_factory, storage, cache, omr_reader=file_service)
        assert processor.process_next() is True

        early = client.post(f"{API}/mock-exams/{exam_id}/publish", headers=actors.admin)
        assert (early.status_code, early.json()["code"]) == (409, "SCAN_DEADLINE_NOT_PASSED")
        # Only a super-admin may confirm publishing before the deadline.
        admin_early = client.post(
            f"{API}/mock-exams/{exam_id}/publish", headers=actors.admin, params={"beforeDeadline": "true"}
        )
        assert (admin_early.status_code, admin_early.json()["code"]) == (409, "SCAN_DEADLINE_NOT_PASSED")

        # A scan that came in before the deadline and is still in the queue.
        deliver(session_factory, omr_event(exam_id, uuid.uuid4(), uuid.uuid4(), utcnow()))
        client.patch(
            f"{API}/mock-exams/{exam_id}",
            headers=actors.admin,
            json={"scanDeadline": iso(utcnow() - timedelta(minutes=1))},
        )
        pending = client.post(f"{API}/mock-exams/{exam_id}/publish", headers=actors.admin)
        assert (pending.status_code, pending.json()["code"]) == (409, "IMPORT_IN_PROGRESS")

        with session_factory() as session:
            assert imports_repo.has_open_jobs(session, uuid.UUID(exam_id))
            for job in session.scalars(select(ImportJob).where(ImportJob.status == JobStatus.QUEUED)):
                job.status = JobStatus.FAILED
            session.commit()
        published = client.post(f"{API}/mock-exams/{exam_id}/publish", headers=actors.admin)
        assert published.status_code == 200, published.text
        assert published.json()["status"] == "PUBLISHED"

        locked = client.patch(f"{API}/mock-exams/{exam_id}", headers=actors.admin, json={"code": "NEW"})
        assert (locked.status_code, locked.json()["code"]) == (409, "EXAM_ALREADY_PUBLISHED")
