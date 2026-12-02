"""Branch and student scoping rules shared by the use cases."""

import uuid

from sqlalchemy.orm import Session

from app.auth.keycloak import CurrentUser
from app.errors import ForbiddenError, NotFoundError
from app.models import GuardianLinkReplica, StudentReplica
from app.models.enums import Role


def ensure_branch_staff(user: CurrentUser, branch_id: uuid.UUID) -> None:
    """Teachers and admins act only on their own branch (branch_id claim in the token).

    A super-admin manages every branch.
    """
    if not user.has_any_role(Role.ADMIN, Role.TEACHER):
        raise ForbiddenError("ROLE_NOT_ALLOWED", "Only teachers and admins can access branch data")
    if user.has_any_role(Role.SUPER_ADMIN):
        return
    if user.branch_id is None:
        raise ForbiddenError("BRANCH_CLAIM_MISSING", "Token carries no branch_id claim")
    if user.branch_id != branch_id:
        raise ForbiddenError(
            "BRANCH_NOT_ALLOWED", "The resource belongs to another branch", branch_id=str(branch_id)
        )


def is_guardian_of(session: Session, guardian_id: uuid.UUID, student_id: uuid.UUID) -> bool:
    """True when the student's guardian in guardian_link_replica is this user."""
    link = session.get(GuardianLinkReplica, student_id)
    return link is not None and link.guardian_id == guardian_id


def ensure_can_view_student(session: Session, user: CurrentUser, student_id: uuid.UUID) -> None:
    """Students see themselves; guardians see the students linked to them; teachers and admins see
    students of their branch. A user with several roles keeps the access of each role (an admin who is
    also a guardian sees their own child in another branch).
    """
    if user.has_any_role(Role.STUDENT) and user.id == student_id:
        return
    if user.has_any_role(Role.GUARDIAN) and is_guardian_of(session, user.id, student_id):
        return
    if user.has_any_role(Role.ADMIN, Role.TEACHER):
        replica = session.get(StudentReplica, student_id)
        if replica is None:
            raise NotFoundError(
                "STUDENT_NOT_FOUND", "Student is unknown to this service", student_id=str(student_id)
            )
        ensure_branch_staff(user, replica.branch_id)
        return
    if user.has_any_role(Role.GUARDIAN):
        raise ForbiddenError(
            "GUARDIAN_NOT_LINKED", "The student is not linked to this guardian", student_id=str(student_id)
        )
    raise ForbiddenError(
        "STUDENT_NOT_ALLOWED", "You can only view your own results", student_id=str(student_id)
    )
