"""Uploading an answer sheet: every check, then the files, then the event, in this order.

1. The exam is in the student's scannable list (exam-analysis) and its type is on this form.
2. The photo is read; every required field must be readable (app.omr.reader).
3. The marked session matches the exam type (session 1 = TYT, 2 = AYT).
4. The number on the sheet is the caller's student number (user service).
5. Photo (OMR_SHEET) and result line (OMR_RESULT) go to the file service.
6. The scan row and OmrResultReady are written in one transaction; the relay sends the event.
"""

import time
import uuid
from dataclasses import dataclass

import cv2
import numpy as np
import structlog
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.keycloak import CurrentUser
from app.clients.exam_analysis import ExamAnalysisClient
from app.clients.file_service import FileServiceClient
from app.clients.user import UserClient
from app.errors import BusinessRuleError, ConflictError, ForbiddenError
from app.events.outbox import OmrResultReady, add_event
from app.models import Scan
from app.models.base import utcnow
from app.models.enums import Role
from app.observability.metrics import APPLICATION, SHEET_READ_SECONDS, SHEETS_READ
from app.omr import canonical, image
from app.omr.layout import Layout
from app.omr.reader import ReadOptions, SheetReading, read_sheet

logger = structlog.get_logger(__name__)


@dataclass(frozen=True)
class ScanResult:
    scan: Scan
    reading: SheetReading
    student_no: str


def same_number(on_sheet: str, account: str) -> bool:
    """Leading zeros do not matter (0000123 on the sheet is student 123); letters never match."""
    return account.isdigit() and on_sheet.lstrip("0") == account.lstrip("0")


def _session_of(layout: Layout, exam_type: str) -> str:
    return next(key for key, session in layout.sessions.items() if session.exam_type == exam_type)


def _jpeg(data: bytes, max_pixels: int) -> bytes:
    """The photo as stored: decoded and re-encoded, so EXIF (the phone's GPS position) is dropped."""
    ok, encoded = cv2.imencode(".jpg", image.decode(data, max_pixels), [cv2.IMWRITE_JPEG_QUALITY, 90])
    assert ok
    return np.asarray(encoded).tobytes()


class ScanService:
    def __init__(
        self,
        exams: ExamAnalysisClient,
        users: UserClient,
        files: FileServiceClient,
        layout: Layout,
        options: ReadOptions,
    ) -> None:
        self._exams = exams
        self._users = users
        self._files = files
        self._layout = layout
        self._options = options

    def upload(
        self, session: Session, user: CurrentUser, token: str, mock_exam_id: uuid.UUID, data: bytes
    ) -> ScanResult:
        try:
            result = self._upload(session, user, token, mock_exam_id, data)
        except Exception:
            SHEETS_READ.labels(application=APPLICATION, outcome="rejected").inc()
            raise
        SHEETS_READ.labels(application=APPLICATION, outcome="read").inc()
        return result

    def _upload(
        self, session: Session, user: CurrentUser, token: str, mock_exam_id: uuid.UUID, data: bytes
    ) -> ScanResult:
        if not user.has_any_role(Role.STUDENT):
            raise ForbiddenError(
                "STUDENT_ROLE_REQUIRED", "Only students upload answer sheets", user_id=str(user.id)
            )

        # exam-analysis keeps the first result, so a later sheet would be stored and never scored.
        # shortcut: two uploads sent at the same instant both pass; add a unique constraint on
        # (student_id, mock_exam_id) if that happens.
        previous = select(Scan.id).where(Scan.student_id == user.id, Scan.mock_exam_id == mock_exam_id)
        if session.scalar(previous.limit(1)) is not None:
            raise ConflictError(
                "SCAN_ALREADY_UPLOADED",
                "The student already uploaded a sheet for this exam",
                mock_exam_id=str(mock_exam_id),
            )

        exam_type = self._exams.scannable_exam_type(mock_exam_id, token)
        supported = {value.exam_type for value in self._layout.sessions.values()}
        if exam_type not in supported:
            raise BusinessRuleError(
                "EXAM_TYPE_NOT_SUPPORTED", "The form has no layout for this exam type", exam_type=exam_type
            )

        started = time.perf_counter()
        reading = read_sheet(data, self._layout, self._options)
        SHEET_READ_SECONDS.labels(application=APPLICATION).observe(time.perf_counter() - started)
        if reading.exam_type != exam_type:
            raise BusinessRuleError(
                "SESSION_MISMATCH",
                "Marked session does not match the exam type",
                examType=exam_type,
                session=_session_of(self._layout, exam_type),
                log_context={"marked_session": reading.session},
            )

        student_no = self._users.student_number(user.id, token)
        if not same_number(reading.student_no, student_no):
            # Neither number is logged (KVKK): only that they differ.
            raise BusinessRuleError(
                "STUDENT_NO_MISMATCH", "Number on the sheet is not the caller's", student_id=str(user.id)
            )

        sheet_file_id = self._files.upload(
            "OMR_SHEET", "sheet.jpg", _jpeg(data, self._options.max_pixels), "image/jpeg"
        )
        # The account's number, not the sheet's: exam-analysis matches it exactly (0000123 != 123).
        line = canonical.format_line(
            student_no=student_no,
            booklet=reading.booklet,
            class_section=reading.class_section,
            sheet_ref=sheet_file_id,
            answers=reading.answers,
        )
        result_file_id = self._files.upload("OMR_RESULT", "result.txt", line.encode(), "text/plain")

        scan = Scan(
            student_id=user.id,
            mock_exam_id=mock_exam_id,
            sheet_file_id=sheet_file_id,
            result_file_id=result_file_id,
            exam_type=exam_type,
            booklet=reading.booklet,
            marked_count=reading.marked_count,
            multiple_count=reading.multiple_count,
            scanned_at=utcnow(),
        )
        session.add(scan)
        add_event(
            session,
            OmrResultReady(
                mock_exam_id=mock_exam_id,
                student_id=user.id,
                result_file_id=result_file_id,
                scanned_at=scan.scanned_at,
            ),
        )
        session.commit()
        logger.info(
            "scan.read",
            scan_id=str(scan.id),
            student_id=str(user.id),
            mock_exam_id=str(mock_exam_id),
            exam_type=exam_type,
            marked=reading.marked_count,
            multiple=reading.multiple_count,
        )
        return ScanResult(scan=scan, reading=reading, student_no=student_no)
