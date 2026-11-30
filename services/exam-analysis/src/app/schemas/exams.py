import uuid
from datetime import date, datetime

from pydantic import AwareDatetime, Field, field_validator

from app.models.enums import ExamStatus, ScoringSource
from app.schemas.common import ApiModel

# Letters, digits and dashes; stored in upper case (printed on the answer sheet).
EXAM_CODE_PATTERN = r"^[A-Za-z0-9-]+$"


def normalize_exam_code(value: str | None) -> str | None:
    return None if value is None else value.upper()


class MockExamCreate(ApiModel):
    exam_type_id: uuid.UUID
    name: str = Field(min_length=1, max_length=200)
    publisher: str | None = Field(default=None, max_length=200)
    exam_date: date
    branch_id: uuid.UUID
    scoring_source: ScoringSource
    # Empty: the service picks one (8 characters).
    code: str | None = Field(default=None, min_length=1, max_length=32, pattern=EXAM_CODE_PATTERN)
    # Empty: students cannot scan their sheets with the phone until an admin sets it.
    scan_deadline: AwareDatetime | None = None

    _upper_code = field_validator("code")(normalize_exam_code)


class MockExamUpdate(ApiModel):
    """PATCH: only the fields sent are changed. scanDeadline: null closes scanning."""

    code: str | None = Field(default=None, min_length=1, max_length=32, pattern=EXAM_CODE_PATTERN)
    scan_deadline: AwareDatetime | None = None

    _upper_code = field_validator("code")(normalize_exam_code)


class MockExamRead(ApiModel):
    id: uuid.UUID
    exam_type_id: uuid.UUID
    name: str
    publisher: str | None
    exam_date: date
    branch_id: uuid.UUID
    status: ExamStatus
    scoring_source: ScoringSource
    created_at: datetime
    code: str
    scan_deadline: datetime | None


class ScannableExamRead(ApiModel):
    """An exam a student can scan the answer sheet for now (answer key ready, deadline ahead)."""

    id: uuid.UUID
    code: str
    name: str
    exam_type_id: uuid.UUID
    exam_date: date
    scan_deadline: datetime


class AnswerKeyItemIn(ApiModel):
    booklet: str = Field(min_length=1, max_length=1, pattern=r"^[A-Z]$")
    question_no: int = Field(gt=0, le=500)
    subject_id: uuid.UUID
    topic_id: uuid.UUID
    correct_answer: str = Field(min_length=1, max_length=1, pattern=r"^[A-E]$")


class AnswerKeyReplace(ApiModel):
    items: list[AnswerKeyItemIn] = Field(min_length=1)


class AnswerKeyItemRead(ApiModel):
    id: uuid.UUID
    booklet: str
    question_no: int
    subject_id: uuid.UUID
    topic_id: uuid.UUID
    correct_answer: str
    is_cancelled: bool
