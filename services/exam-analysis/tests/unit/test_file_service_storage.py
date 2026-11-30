"""FileServiceStorage against a fake file service and Keycloak (httpx.MockTransport)."""

import uuid

import httpx
import pytest

from app.errors import BusinessRuleError, DependencyUnavailableError, NotFoundError
from app.storage.file_service import FileServiceStorage

TOKEN_URL = "http://keycloak/realms/dershane/protocol/openid-connect/token"


class FakeServices:
    """Answers the token endpoint and GET /files/{id}/content; records the calls."""

    def __init__(self) -> None:
        self.token_requests: list[dict[str, str]] = []
        self.downloads: list[str] = []
        self.issued = 0
        self.file_status = 200
        self.reject_token_once = False
        self.token_status = 200

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if str(request.url) == TOKEN_URL:
            self.token_requests.append(dict(httpx.QueryParams(request.content.decode())))
            if self.token_status != 200:
                return httpx.Response(self.token_status, json={"error": "invalid_client"})
            self.issued += 1
            return httpx.Response(200, json={"access_token": f"token-{self.issued}", "expires_in": 300})
        self.downloads.append(request.headers["Authorization"])
        if self.reject_token_once:
            self.reject_token_once = False
            return httpx.Response(401)
        if self.file_status != 200:
            return httpx.Response(self.file_status)
        return httpx.Response(200, content=b"ST7001AABCDEA\n")


@pytest.fixture
def services() -> FakeServices:
    return FakeServices()


@pytest.fixture
def reader(services: FakeServices) -> FileServiceStorage:
    http = httpx.Client(base_url="http://file-api:8000", transport=httpx.MockTransport(services))
    return FileServiceStorage(http, token_url=TOKEN_URL, client_id="exam-analysis-service", client_secret="s3cret")


def test_downloads_with_a_client_credentials_token_kept_between_calls(reader, services) -> None:
    assert reader.get(uuid.uuid4()) == b"ST7001AABCDEA\n"
    assert reader.get(uuid.uuid4()) == b"ST7001AABCDEA\n"

    assert services.token_requests == [
        {"grant_type": "client_credentials", "client_id": "exam-analysis-service", "client_secret": "s3cret"}
    ]
    assert services.downloads == ["Bearer token-1", "Bearer token-1"]


def test_a_rejected_token_is_replaced_once(reader, services) -> None:
    reader.get(uuid.uuid4())
    services.reject_token_once = True

    assert reader.get(uuid.uuid4()) == b"ST7001AABCDEA\n"
    assert services.downloads[-2:] == ["Bearer token-1", "Bearer token-2"]


@pytest.mark.parametrize(
    ("status", "error", "code"),
    [
        (404, NotFoundError, "FILE_NOT_FOUND"),
        (503, DependencyUnavailableError, "FILE_SERVICE_UNAVAILABLE"),
        (401, DependencyUnavailableError, "FILE_SERVICE_UNAVAILABLE"),
        (403, BusinessRuleError, "FILE_SERVICE_REJECTED"),
    ],
)
def test_file_service_answers_map_to_domain_errors(reader, services, status, error, code) -> None:
    services.file_status = status

    with pytest.raises(error) as raised:
        reader.get(uuid.uuid4())

    assert raised.value.code == code


def test_keycloak_failure_is_retryable(reader, services) -> None:
    services.token_status = 401

    with pytest.raises(DependencyUnavailableError) as raised:
        reader.get(uuid.uuid4())

    assert raised.value.code == "IDENTITY_PROVIDER_UNAVAILABLE"
    assert services.downloads == []


def test_unreachable_file_service_is_retryable(services) -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        if str(request.url) == TOKEN_URL:
            return services(request)
        raise httpx.ConnectError("connection refused", request=request)

    http = httpx.Client(base_url="http://file-api:8000", transport=httpx.MockTransport(refuse))
    reader = FileServiceStorage(http, token_url=TOKEN_URL, client_id="c", client_secret="s")

    with pytest.raises(DependencyUnavailableError) as raised:
        reader.get(uuid.uuid4())

    assert raised.value.context["error"] == "ConnectError"
