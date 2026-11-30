"""Reads optical results from the file service (GET /api/v1/files/{id}/content).

The file service only hands an OMR_RESULT file to the exam-analysis-service account, so the worker
first gets a token from Keycloak with that client's id and secret (client credentials) and sends it
as a bearer token. The token is kept until shortly before it expires.

Errors, as the import processor needs them:
  404            NotFoundError: the file does not exist; retrying cannot help, the job fails.
  network, 5xx,  DependencyUnavailableError: the job is retried later.
  401 and Keycloak problems
  other 4xx      BusinessRuleError: the request itself is wrong; the job fails.
"""

import time
import uuid

import httpx
import structlog

from app.errors import BusinessRuleError, DependencyUnavailableError, NotFoundError

logger = structlog.get_logger(__name__)

# Renew the token this many seconds before Keycloak's expiry, so it does not expire in flight.
TOKEN_RENEWAL_MARGIN_SECONDS = 30


class FileServiceStorage:
    def __init__(
        self,
        http: httpx.Client,
        *,
        token_url: str,
        client_id: str,
        client_secret: str,
    ) -> None:
        # http carries the file service's base URL and the timeout.
        self._http = http
        self._token_url = token_url
        self._client_id = client_id
        self._client_secret = client_secret
        self._token: str | None = None
        self._token_expires_at = 0.0

    def get(self, file_id: uuid.UUID) -> bytes:
        response = self._download(file_id)
        if response.status_code == httpx.codes.UNAUTHORIZED:
            # The token may have been revoked or the clock is off: one more try with a new token.
            self._token = None
            response = self._download(file_id)
        if response.status_code == httpx.codes.OK:
            logger.info("file_service.file_read", file_id=str(file_id), size=len(response.content))
            return response.content
        if response.status_code == httpx.codes.NOT_FOUND:
            raise NotFoundError("FILE_NOT_FOUND", "The file service has no such file", file_id=str(file_id))
        if response.status_code == httpx.codes.UNAUTHORIZED or response.status_code >= 500:
            raise DependencyUnavailableError(
                "FILE_SERVICE_UNAVAILABLE",
                "The file service did not hand out the file",
                file_id=str(file_id),
                status=response.status_code,
            )
        raise BusinessRuleError(
            "FILE_SERVICE_REJECTED",
            "The file service rejected the request",
            file_id=str(file_id),
            status=response.status_code,
        )

    def _download(self, file_id: uuid.UUID) -> httpx.Response:
        headers = {"Authorization": f"Bearer {self._access_token()}"}
        try:
            return self._http.get(f"/api/v1/files/{file_id}/content", headers=headers)
        except httpx.HTTPError as exc:
            raise DependencyUnavailableError(
                "FILE_SERVICE_UNAVAILABLE",
                "The file service could not be reached",
                file_id=str(file_id),
                error=type(exc).__name__,
            ) from exc

    def _access_token(self) -> str:
        if self._token is not None and time.monotonic() < self._token_expires_at:
            return self._token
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
            token = body["access_token"]
            lifetime = float(body.get("expires_in", 60))
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            # Wrong secret, Keycloak down or an unexpected answer: retried like an unreachable service.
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


def build_file_service_storage(
    *, base_url: str, timeout_seconds: float, token_url: str, client_id: str, client_secret: str
) -> FileServiceStorage:
    return FileServiceStorage(
        httpx.Client(base_url=base_url, timeout=timeout_seconds),
        token_url=token_url,
        client_id=client_id,
        client_secret=client_secret,
    )
