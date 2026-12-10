import uuid
from typing import Annotated

from fastapi import APIRouter, File, Form, UploadFile, status

from app.api.dependencies import ScanServiceDep, SessionDep, SettingsDep
from app.auth.dependencies import AnyUser, BearerToken
from app.errors import BusinessRuleError, PayloadTooLargeError
from app.schemas import ScanView

router = APIRouter(prefix="/omr", tags=["omr"])


@router.post(
    "/scans",
    status_code=status.HTTP_201_CREATED,
    response_model=ScanView,
    response_model_by_alias=True,
    summary="Upload a photo of the student's answer sheet for an exam",
)
def upload_scan(
    user: AnyUser,
    token: BearerToken,
    session: SessionDep,
    service: ScanServiceDep,
    settings: SettingsDep,
    image: Annotated[UploadFile, File(description="Photo of the answer sheet (JPEG or PNG)")],
    mock_exam_id: Annotated[uuid.UUID, Form(alias="mockExamId")],
) -> ScanView:
    data = image.file.read(settings.max_image_bytes + 1)
    if not data:
        raise BusinessRuleError("IMAGE_EMPTY", "Uploaded image is empty")
    if len(data) > settings.max_image_bytes:
        raise PayloadTooLargeError(
            "IMAGE_TOO_LARGE", "Image exceeds the size limit", maxMegabytes=settings.max_image_megabytes
        )
    result = service.upload(session, user, token, mock_exam_id, data)
    return ScanView(
        id=result.scan.id,
        mock_exam_id=mock_exam_id,
        exam_type=result.scan.exam_type,
        student_no=result.student_no,
        booklet=result.reading.booklet,
        session=result.reading.session,
        class_section=result.reading.class_section,
        question_count=len(result.reading.answers),
        marked_count=result.reading.marked_count,
        multiple_count=result.reading.multiple_count,
        scanned_at=result.scan.scanned_at,
    )
