"""Stores the sheet photo (OMR_SHEET) and the result line (OMR_RESULT) in the file service.

The file service accepts both only from the omr-service Keycloak client, so this client first gets a
token with that client's id and secret (client credentials) and keeps it until shortly before it
expires. Every failure is a 503 for the student: the photo was read, it just cannot be stored now.
"""

import time
import uuid

import httpx
import structlog

from app.errors import DependencyUnavailableError

logger = structlog.get_logger(__name__)

# Renew the token this many seconds before Keycloak's expiry, so it does not expire in flight.
TOKEN_RENEWAL_MARGIN_SECONDS = 30


class FileServiceClient:
    def __init__(
        self, http: httpx.Client, *, token_url: str, client_id: str, client_secret: str | None
    ) -> None:
        self._http = http
        self._token_url = token_url
        self._client_id = client_id
        self._client_secret = client_secret
        self._token: str | None = None
        self._token_expires_at = 0.0

    def upload(self, purpose: str, filename: str, content: bytes, content_type: str) -> uuid.UUID:
        response = self._post(purpose, filename, content, content_type)
        if response.status_code == httpx.codes.UNAUTHORIZED:
            self._token = None  # revoked or clock skew: one more try with a new token
            response = self._post(purpose, filename, content, content_type)
        if response.status_code != httpx.codes.CREATED:
            raise DependencyUnavailableError(
                "FILE_SERVICE_UNAVAILABLE",
                "The file service refused the upload",
                purpose=purpose,
                status=response.status_code,
            )
        file_id = uuid.UUID(response.json()["id"])
        logger.info("file_service.file_stored", purpose=purpose, file_id=str(file_id), size=len(content))
        return file_id

    def _post(self, purpose: str, filename: str, content: bytes, content_type: str) -> httpx.Response:
        try:
            return self._http.post(
                "/api/v1/files",
                headers={"Authorization": f"Bearer {self._access_token()}"},
                data={"purpose": purpose},
                files={"file": (filename, content, content_type)},
            )
        except httpx.HTTPError as exc:
            raise DependencyUnavailableError(
                "FILE_SERVICE_UNAVAILABLE", "The file service could not be reached", error=type(exc).__name__
            ) from exc

    def _access_token(self) -> str:
        if self._token is not None and time.monotonic() < self._token_expires_at:
            return self._token
        if not self._client_secret:
            raise DependencyUnavailableError(
                "FILE_SERVICE_UNAVAILABLE", "FILE_CLIENT_SECRET is not set", client_id=self._client_id
            )
        try:
            response = self._http.post(
                self._token_url,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self._client_id,
                    "client_secret": self._client_secret,
                },
            )
            response.raise_for_status()
            body = response.json()
            token, lifetime = body["access_token"], float(body.get("expires_in", 60))
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            raise DependencyUnavailableError(
                "IDENTITY_PROVIDER_UNAVAILABLE",
                "No token for the file service could be obtained",
                client_id=self._client_id,
                error=type(exc).__name__,
            ) from exc
        self._token = token
        self._token_expires_at = time.monotonic() + max(lifetime - TOKEN_RENEWAL_MARGIN_SECONDS, 0)
        logger.info("file_service.token_obtained", client_id=self._client_id, expires_in=lifetime)
        return token
