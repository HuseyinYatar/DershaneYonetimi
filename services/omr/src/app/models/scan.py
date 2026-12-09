import uuid
from datetime import datetime

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, utcnow


class Scan(Base):
    """One answer sheet a student uploaded and that was read successfully.

    Holds identifiers only: the photo (OMR_SHEET) and the result line (OMR_RESULT) are in the
    file service, the scores in exam-analysis. Rejected photos leave no row (their reason is logged).
    """

    __tablename__ = "scan"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    student_id: Mapped[uuid.UUID] = mapped_column(index=True)
    mock_exam_id: Mapped[uuid.UUID] = mapped_column(index=True)
    sheet_file_id: Mapped[uuid.UUID]
    result_file_id: Mapped[uuid.UUID] = mapped_column(unique=True)
    exam_type: Mapped[str] = mapped_column(String(16))
    booklet: Mapped[str] = mapped_column(String(1))
    marked_count: Mapped[int]
    multiple_count: Mapped[int]
    scanned_at: Mapped[datetime] = mapped_column(default=utcnow)
