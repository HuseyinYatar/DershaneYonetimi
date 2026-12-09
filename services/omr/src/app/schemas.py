import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class ScanView(BaseModel):
    """What was read from the sheet, shown to the student so a wrong reading is noticed at once."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: uuid.UUID
    mock_exam_id: uuid.UUID
    exam_type: str
    student_no: str
    booklet: str
    session: str
    class_section: str
    question_count: int
    marked_count: int
    multiple_count: int
    scanned_at: datetime
