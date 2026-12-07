"""Domain errors and their user-facing texts.

Every rejected operation raises one of these instead of returning early. The API exception
handler logs each rejection exactly once (code + identifiers, never personal data) and answers
with an RFC 9457 ProblemDetail whose `detail` is Turkish (English with `Accept-Language: en`).
"""

from typing import Any


class DomainError(Exception):
    status_code: int = 400

    # Positional-only, so context may itself carry keys named "code" or "message".
    def __init__(
        self, code: str, message: str, /, *, log_context: dict[str, Any] | None = None, **context: Any
    ) -> None:
        super().__init__(message)
        self.code = code
        # English, for logs and as a fallback when MESSAGES has no entry.
        self.message = message
        # Only identifiers, counts and enum values belong here: the context is logged and returned.
        self.context = context
        # Logged but never returned, e.g. why a file is "not found" (missing or not shared with
        # the caller): the response must not reveal that the file exists.
        self.log_context = log_context or {}


class UnauthorizedError(DomainError):
    status_code = 401


class ForbiddenError(DomainError):
    status_code = 403


class NotFoundError(DomainError):
    status_code = 404


class ConflictError(DomainError):
    status_code = 409


class PayloadTooLargeError(DomainError):
    status_code = 413


class BusinessRuleError(DomainError):
    """The request is well-formed but violates a domain rule."""

    status_code = 422


class DependencyUnavailableError(DomainError):
    status_code = 503


# errorCode -> (Turkish, English). Turkish is the default language of the API.
MESSAGES: dict[str, tuple[str, str]] = {
    "TOKEN_MISSING": ("Bu işlem için giriş yapmanız gerekiyor.", "You need to log in for this operation."),
    "TOKEN_INVALID": (
        "Oturum bilgisi geçersiz. Lütfen tekrar giriş yapın.",
        "The session is invalid. Please log in again.",
    ),
    "TOKEN_EXPIRED": (
        "Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.",
        "Your session has expired. Please log in again.",
    ),
    "IDENTITY_PROVIDER_UNAVAILABLE": (
        "Kimlik doğrulama servisine şu anda ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.",
        "The identity service is unavailable. Please try again later.",
    ),
    "STUDENT_ROLE_REQUIRED": (
        "Optik formu yalnızca öğrenciler yükleyebilir.",
        "Only students can upload an answer sheet.",
    ),
    "SCAN_ALREADY_UPLOADED": (
        "Bu denemenin optiğini daha önce yüklediniz.",
        "You have already uploaded the answer sheet for this exam.",
    ),
    "EXAM_NOT_SCANNABLE": (
        "Bu deneme için şu anda optik yüklenemiyor. "
        "Son okutma tarihi geçmiş veya cevap anahtarı hazır değil.",
        "Answer sheets cannot be uploaded for this exam now.",
    ),
    "EXAM_TYPE_NOT_SUPPORTED": (
        "Bu optik form yalnızca TYT ve AYT denemeleri için okunabilir.",
        "This answer sheet can only be read for TYT and AYT exams.",
    ),
    "IMAGE_EMPTY": ("Fotoğraf boş.", "The image is empty."),
    "IMAGE_TOO_LARGE": (
        "Fotoğraf çok büyük. En fazla {maxMegabytes} MB yükleyebilirsiniz.",
        "The image is too large. The limit is {maxMegabytes} MB.",
    ),
    "INVALID_IMAGE": (
        "Fotoğraf açılamadı. JPEG veya PNG bir fotoğraf yükleyin.",
        "The image could not be opened. Upload a JPEG or PNG photo.",
    ),
    "IMAGE_TOO_BLURRY": (
        "Fotoğraf bulanık. Kâğıdı düz bir yüzeye koyup telefonu sabit tutarak yeniden çekin.",
        "The photo is blurry. Take it again with the phone held still.",
    ),
    "SHEET_NOT_RECOGNIZED": (
        "Optik form fotoğrafta bulunamadı. Kâğıdın tamamı ve dört köşesi görünecek şekilde yeniden çekin.",
        "The answer sheet was not found in the photo. Make sure the whole sheet is visible.",
    ),
    "STUDENT_NO_UNREADABLE": (
        "Optikteki numara okunamadı. Her haneye yalnızca bir işaret koyun.",
        "The student number could not be read.",
    ),
    "BOOKLET_UNREADABLE": (
        "Kitapçık türü okunamadı. Kitapçık türünden yalnızca birini işaretleyin.",
        "The booklet type could not be read.",
    ),
    "SESSION_UNREADABLE": (
        "Oturum okunamadı. 1. veya 2. oturumdan yalnızca birini işaretleyin.",
        "The session could not be read.",
    ),
    "CLASS_SECTION_UNREADABLE": (
        "Sınıf/şube okunamadı. Sınıfınızı ve şubenizi birer kez işaretleyin.",
        "The class and section could not be read.",
    ),
    "SESSION_MISMATCH": (
        "Optikte işaretlenen oturum seçtiğiniz denemeye uymuyor. "
        "{examType} denemesi için {session}. oturum işaretlenmeli.",
        "The marked session does not match the selected exam.",
    ),
    "STUDENT_NO_MISMATCH": (
        "Optikteki numara hesabınızdaki öğrenci numarasıyla aynı değil.",
        "The number on the sheet is not your student number.",
    ),
    "STUDENT_NOT_FOUND": (
        "Öğrenci kaydınız bulunamadı.",
        "Your student record was not found.",
    ),
    "EXAM_ANALYSIS_UNAVAILABLE": (
        "Deneme bilgilerine şu anda ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.",
        "Exam information is unavailable. Please try again later.",
    ),
    "USER_SERVICE_UNAVAILABLE": (
        "Öğrenci bilgilerine şu anda ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.",
        "Student information is unavailable. Please try again later.",
    ),
    "FILE_SERVICE_UNAVAILABLE": (
        "Optik şu anda kaydedilemiyor. Lütfen biraz sonra tekrar deneyin.",
        "The sheet cannot be stored now. Please try again later.",
    ),
    "VALIDATION_ERROR": (
        "İstek geçersiz. Lütfen gönderilen alanları kontrol edin.",
        "The request is invalid.",
    ),
    "INTERNAL_ERROR": ("Beklenmeyen bir hata oluştu.", "An unexpected error occurred."),
}


def localized_message(code: str, accept_language: str | None, fallback: str, **context: Any) -> str:
    texts = MESSAGES.get(code)
    if texts is None:
        return fallback
    turkish, english = texts
    text = english if (accept_language or "").lower().startswith("en") else turkish
    try:
        return text.format(**context)
    except KeyError, IndexError:
        return text
