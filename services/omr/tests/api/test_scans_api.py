import json
import uuid
from dataclasses import dataclass, field

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.api.dependencies import get_scan_service
from app.auth.dependencies import get_token_verifier
from app.auth.keycloak import KeycloakTokenVerifier
from app.clients.exam_analysis import ExamAnalysisClient
from app.clients.file_service import FileServiceClient
from app.clients.user import UserClient
from app.config import Settings, get_settings
from app.main import create_app
from app.models import OutboxEvent, Scan
from app.omr.layout import load_layout
from app.omr.reader import ReadOptions
from app.scans.service import ScanService, same_number
from tests.conftest import TEST_AUDIENCE, TEST_ISSUER
from tests.sheet_factory import Marks, photograph, render

pytestmark = pytest.mark.integration

LAYOUT = load_layout("pronet-yks-1")
STUDENT = uuid.uuid4()
TYT_EXAM, AYT_EXAM, LGS_EXAM = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
TYT_TYPE, AYT_TYPE, LGS_TYPE = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()


@dataclass
class Backends:
    """What the other services answer, and what the file service received."""

    student_number: str = "1234567"
    scannable: list[uuid.UUID] = field(default_factory=lambda: [TYT_EXAM, AYT_EXAM, LGS_EXAM])
    down: set[str] = field(default_factory=set)
    stored: list[tuple[str, bytes]] = field(default_factory=list)

    def handle(self, request: httpx.Request) -> httpx.Response:
        host, path = request.url.host, request.url.path
        if host in self.down:
            raise httpx.ConnectError("down", request=request)
        if host == "keycloak":
            return httpx.Response(200, json={"access_token": "service-token", "expires_in": 300})
        if host == "exam" and path.endswith("/scannable"):
            types = {TYT_EXAM: TYT_TYPE, AYT_EXAM: AYT_TYPE, LGS_EXAM: LGS_TYPE}
            exams = [{"id": str(e), "examTypeId": str(types[e])} for e in self.scannable]
            return httpx.Response(200, json=exams)
        if host == "exam" and path.endswith("/exam-types"):
            codes = [(TYT_TYPE, "TYT"), (AYT_TYPE, "AYT"), (LGS_TYPE, "LGS")]
            return httpx.Response(200, json=[{"id": str(i), "code": c} for i, c in codes])
        if host == "user" and path == f"/api/v1/students/{STUDENT}":
            return httpx.Response(200, json={"id": str(STUDENT), "studentNumber": self.student_number})
        if host == "files":
            assert request.headers["authorization"] == "Bearer service-token"
            body = request.read()
            purpose = "OMR_SHEET" if b'name="purpose"\r\n\r\nOMR_SHEET' in body else "OMR_RESULT"
            self.stored.append((purpose, body))
            return httpx.Response(201, json={"id": str(uuid.uuid4())})
        return httpx.Response(404)


@pytest.fixture
def backends() -> Backends:
    return Backends()


@pytest.fixture
def client(session_factory, signing_keys, backends: Backends) -> TestClient:
    settings = Settings(environment="test")
    app = create_app(settings)
    public_key = signing_keys.private_key.public_key()
    transport = httpx.MockTransport(backends.handle)

    def http(host: str) -> httpx.Client:
        return httpx.Client(base_url=f"http://{host}", transport=transport)

    service = ScanService(
        ExamAnalysisClient(http("exam")),
        UserClient(http("user")),
        FileServiceClient(
            http("files"), token_url="http://keycloak/token", client_id="omr-service", client_secret="s"
        ),
        LAYOUT,
        ReadOptions(),
    )
    app.dependency_overrides[get_token_verifier] = lambda: KeycloakTokenVerifier(
        Settings(oidc_issuer=TEST_ISSUER, oidc_audience=TEST_AUDIENCE), key_resolver=lambda _: public_key
    )
    app.dependency_overrides[get_scan_service] = lambda: service
    app.dependency_overrides[get_settings] = lambda: settings
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def upload(client: TestClient, make_token):
    def send(
        photo: bytes, exam: uuid.UUID = TYT_EXAM, roles: tuple[str, ...] = ("student",)
    ) -> httpx.Response:
        token = make_token(sub=STUDENT, roles=list(roles))
        return client.post(
            "/api/v1/omr/scans",
            headers={"Authorization": f"Bearer {token}"},
            data={"mockExamId": str(exam)},
            files={"image": ("optik.jpg", photo, "image/jpeg")},
        )

    return send


TYT_SHEET = Marks(
    student_no="1234567", booklet="A", session="1", grade="11", section="B", answers={0: "C", 5: "AB"}
)


def test_read_sheet_is_stored_and_announced(upload, backends: Backends, db_session) -> None:
    response = upload(photograph(render(LAYOUT, TYT_SHEET)))

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["studentNo"] == "1234567"
    assert body["examType"] == "TYT"
    assert body["classSection"] == "11B"
    assert (body["questionCount"], body["markedCount"], body["multipleCount"]) == (120, 1, 1)

    assert [purpose for purpose, _ in backends.stored] == ["OMR_SHEET", "OMR_RESULT"]
    line = backends.stored[1][1].split(b"\r\n\r\n", 2)[2].split(b"\r\n--")[0].decode()
    assert line[0:12] == "1234567     "
    assert line[12:17] == "A11B "
    assert line[53:59] == "C    *"

    scan = db_session.scalars(select(Scan)).one()
    event = db_session.scalars(select(OutboxEvent)).one()
    assert event.event_type == "OmrResultReady"
    assert event.envelope["source"] == "omr"
    data = event.envelope["data"]
    assert data == {
        "mockExamId": str(TYT_EXAM),
        "studentId": str(STUDENT),
        "resultFileId": str(scan.result_file_id),
        "scannedAt": data["scannedAt"],
    }
    assert data["scannedAt"].endswith("Z")
    assert event.envelope["occurredAt"].endswith("Z")
    json.dumps(event.envelope)


def test_account_number_goes_to_the_line_when_the_sheet_has_leading_zeros(upload, backends: Backends) -> None:
    backends.student_number = "482"

    response = upload(photograph(render(LAYOUT, Marks(student_no="0000482"))))

    assert response.status_code == 201, response.text
    line = backends.stored[1][1].split(b"\r\n\r\n", 2)[2].decode()
    assert line.startswith("482         ")


@pytest.mark.parametrize(
    ("marks", "exam", "code", "status"),
    [
        (Marks(session="2"), TYT_EXAM, "SESSION_MISMATCH", 422),
        (Marks(session="1"), AYT_EXAM, "SESSION_MISMATCH", 422),
        (Marks(student_no="7654321"), TYT_EXAM, "STUDENT_NO_MISMATCH", 422),
        (Marks(), LGS_EXAM, "EXAM_TYPE_NOT_SUPPORTED", 422),
        (Marks(), uuid.uuid4(), "EXAM_NOT_SCANNABLE", 422),
        (Marks(grade=""), TYT_EXAM, "CLASS_SECTION_UNREADABLE", 422),
    ],
)
def test_rejected_sheet_leaves_nothing_behind(
    upload, backends: Backends, db_session, marks: Marks, exam: uuid.UUID, code: str, status: int
) -> None:
    response = upload(photograph(render(LAYOUT, marks)), exam)

    assert response.status_code == status
    assert response.json()["errorCode"] == code
    assert response.headers["content-type"] == "application/problem+json"
    assert backends.stored == []
    assert db_session.scalars(select(OutboxEvent)).all() == []


def test_session_mismatch_tells_which_session_to_mark(upload) -> None:
    response = upload(photograph(render(LAYOUT, Marks(session="2"))))

    assert response.json()["detail"] == (
        "Optikte işaretlenen oturum seçtiğiniz denemeye uymuyor. TYT denemesi için 1. oturum işaretlenmeli."
    )


def test_second_sheet_for_the_same_exam_is_refused(upload, backends: Backends, db_session) -> None:
    assert upload(photograph(render(LAYOUT, TYT_SHEET))).status_code == 201

    second = upload(photograph(render(LAYOUT, TYT_SHEET)))

    assert (second.status_code, second.json()["errorCode"]) == (409, "SCAN_ALREADY_UPLOADED")
    assert len(backends.stored) == 2  # the first upload's photo and line only
    assert len(db_session.scalars(select(OutboxEvent)).all()) == 1
    # Another exam of the same student is still accepted.
    assert upload(photograph(render(LAYOUT, Marks(session="2"))), AYT_EXAM).status_code == 201


def test_only_students_upload(upload) -> None:
    response = upload(photograph(render(LAYOUT, TYT_SHEET)), roles=("teacher",))

    assert response.status_code == 403
    assert response.json()["errorCode"] == "STUDENT_ROLE_REQUIRED"


def test_unreachable_file_service_is_503_and_nothing_is_announced(
    upload, backends: Backends, db_session
) -> None:
    backends.down.add("files")

    response = upload(photograph(render(LAYOUT, TYT_SHEET)))

    assert response.status_code == 503
    assert response.json()["errorCode"] == "FILE_SERVICE_UNAVAILABLE"
    assert db_session.scalars(select(OutboxEvent)).all() == []


def test_missing_token_is_401(client: TestClient) -> None:
    response = client.post(
        "/api/v1/omr/scans", data={"mockExamId": str(TYT_EXAM)}, files={"image": ("a", b"x")}
    )

    assert response.status_code == 401


@pytest.mark.parametrize(
    ("sheet", "account", "same"),
    [("0000482", "482", True), ("482", "0482", True), ("1234567", "1234568", False), ("123", "12A3", False)],
)
def test_student_number_comparison(sheet: str, account: str, same: bool) -> None:
    assert same_number(sheet, account) is same
