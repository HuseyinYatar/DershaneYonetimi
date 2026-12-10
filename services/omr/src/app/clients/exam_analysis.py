"""Reads the exams a student may scan now, asking exam-analysis with the student's own token.

exam-analysis decides what "scannable" means (the token's branch, answer key loaded, scan deadline
ahead), so this service never repeats those rules.
"""

import uuid

import httpx
import structlog

from app.errors import BusinessRuleError, DependencyUnavailableError

logger = structlog.get_logger(__name__)


class ExamAnalysisClient:
    def __init__(self, http: httpx.Client) -> None:
        self._http = http

    def scannable_exam_type(self, mock_exam_id: uuid.UUID, token: str) -> str:
        """Exam type code (TYT, AYT, ...) of the exam, or EXAM_NOT_SCANNABLE."""
        exams = self._get("/api/v1/mock-exams/scannable", token)
        exam = next((item for item in exams if item.get("id") == str(mock_exam_id)), None)
        if exam is None:
            raise BusinessRuleError(
                "EXAM_NOT_SCANNABLE",
                "Exam is not in the caller's scannable list",
                mock_exam_id=str(mock_exam_id),
            )
        types = self._get("/api/v1/exam-types", token)
        code = next((item.get("code") for item in types if item.get("id") == exam.get("examTypeId")), None)
        if code is None:
            raise DependencyUnavailableError(
                "EXAM_ANALYSIS_UNAVAILABLE",
                "Exam type of a scannable exam is unknown",
                mock_exam_id=str(mock_exam_id),
            )
        return code

    def _get(self, path: str, token: str) -> list[dict]:
        try:
            response = self._http.get(path, headers={"Authorization": f"Bearer {token}"})
        except httpx.HTTPError as exc:
            raise DependencyUnavailableError(
                "EXAM_ANALYSIS_UNAVAILABLE", "exam-analysis could not be reached", error=type(exc).__name__
            ) from exc
        if response.status_code != httpx.codes.OK:
            raise DependencyUnavailableError(
                "EXAM_ANALYSIS_UNAVAILABLE",
                "exam-analysis did not answer",
                path=path,
                status=response.status_code,
            )
        return response.json()
