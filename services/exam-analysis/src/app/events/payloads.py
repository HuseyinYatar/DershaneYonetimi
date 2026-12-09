"""Event contracts. JSON Schemas of the same events live in shared/events/ (envelope.schema.json and
<source>/<EventType>.schema.json) and a contract test keeps them in sync with these models."""

import uuid
from datetime import date, datetime
from typing import Any

from pydantic import Field

from app.schemas.common import ApiModel

SOURCE = "exam-analysis"

class EventEnvelope(ApiModel):
    """Wrapper of every event (shared/events/envelope.schema.json). No other fields are allowed."""
    event_id: uuid.UUID
    event_type: str
    schema_version: int = 1
    occurred_at: datetime
    source: str = SOURCE
    data: dict[str, Any]


class ExamResultsPublished(ApiModel):
    """Published once per exam when an admin publishes the results."""
    mock_exam_id: uuid.UUID
    branch_id: uuid.UUID
    exam_type_code: str
    student_ids: list[uuid.UUID] = Field(min_length=1)
    # Shown in the notification texts (notification service).
    mock_exam_name: str | None = None
    exam_date: date | None = None


class StudentResultAdded(ApiModel):
    """A result added to an already published exam (late matching of an unmatched row)."""
    mock_exam_id: uuid.UUID
    branch_id: uuid.UUID
    student_id: uuid.UUID
    mock_exam_name: str | None = None
    exam_date: date | None = None


class UserUpdated(ApiModel):
    """Full current state of a user (user service). Students feed student_replica; e-mail and phone
    in the event are not needed here and are not read."""

    user_id: uuid.UUID
    role: str
    branch_id: uuid.UUID
    first_name: str = Field(min_length=1)
    last_name: str = Field(min_length=1)
    active: bool
    student_number: str | None
    record_version: int = Field(ge=0)


class StudentAddedToClassroom(ApiModel):
    """A student joined a classroom (user service). Sets class_id in student_replica."""
    membership_id: uuid.UUID
    student_id: uuid.UUID
    classroom_id: uuid.UUID
    branch_id: uuid.UUID
    student_number: str
    full_name: str
    start_date: date


class StudentRemovedFromClassroom(ApiModel):
    """A student left a classroom (user service). Clears class_id in student_replica."""

    membership_id: uuid.UUID
    student_id: uuid.UUID
    classroom_id: uuid.UUID
    branch_id: uuid.UUID
    end_date: date


class GuardianLinked(ApiModel):
    """A guardian was linked to a student, or replaced the previous one (user service). The
    relationship in the event (MOTHER, FATHER ...) is not needed here and is not read."""

    guardian_id: uuid.UUID
    student_id: uuid.UUID


class GuardianUnlinked(ApiModel):
    """A guardian's link to a student was removed (user service). When a guardian is replaced, this
    comes for the old guardian before GuardianLinked for the new one."""

    guardian_id: uuid.UUID
    student_id: uuid.UUID


class OmrResultReady(ApiModel):
    """The optical reading service read a sheet a student scanned with the phone (one sheet per event).

    The result line (omr-canonical-v1) is stored in the file service as OMR_RESULT under
    result_file_id; the worker downloads it with the exam-analysis-service account.
    """

    mock_exam_id: uuid.UUID
    student_id: uuid.UUID
    result_file_id: uuid.UUID
    # When the student scanned the sheet; compared with the exam's scan deadline.
    scanned_at: datetime


PUBLISHED_EVENTS: dict[str, type[ApiModel]] = {
    "ExamResultsPublished": ExamResultsPublished,
    "StudentResultAdded": StudentResultAdded,
}
CONSUMED_EVENTS: dict[str, type[ApiModel]] = {
    "UserUpdated": UserUpdated,
    "StudentAddedToClassroom": StudentAddedToClassroom,
    "StudentRemovedFromClassroom": StudentRemovedFromClassroom,
    "GuardianLinked": GuardianLinked,
    "GuardianUnlinked": GuardianUnlinked,
    "OmrResultReady": OmrResultReady,
}
