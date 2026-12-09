"""The student's own number from the user service (GET /api/v1/students/{id}, the student's token).

The user service lets a student read their own record only, so the number belongs to the caller.
"""

import uuid

import httpx

from app.errors import DependencyUnavailableError, NotFoundError


class UserClient:
    def __init__(self, http: httpx.Client) -> None:
        self._http = http

    def student_number(self, student_id: uuid.UUID, token: str) -> str:
        try:
            response = self._http.get(
                f"/api/v1/students/{student_id}", headers={"Authorization": f"Bearer {token}"}
            )
        except httpx.HTTPError as exc:
            raise DependencyUnavailableError(
                "USER_SERVICE_UNAVAILABLE", "The user service could not be reached", error=type(exc).__name__
            ) from exc
        if response.status_code in (httpx.codes.NOT_FOUND, httpx.codes.FORBIDDEN):
            raise NotFoundError(
                "STUDENT_NOT_FOUND", "No student record for the caller", status=response.status_code
            )
        if response.status_code != httpx.codes.OK:
            raise DependencyUnavailableError(
                "USER_SERVICE_UNAVAILABLE", "The user service did not answer", status=response.status_code
            )
        return str(response.json()["studentNumber"])
