from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MIB = 1024 * 1024


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables (case-insensitive)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "omr"
    environment: str = "local"
    log_level: str = "INFO"

    database_url: str = "postgresql+psycopg://omr_service:omr_service@localhost:5432/omr_service"
    db_pool_size: int = 5

    # Points to Floci locally; left empty in production so boto3 talks to real AWS.
    aws_endpoint_url: str | None = None
    aws_region: str = "eu-central-1"
    # omr-events. Empty: the relay is off and events stay in outbox_event (logged at startup).
    sns_topic_arn: str | None = None
    outbox_relay_interval_seconds: float = 2.0
    outbox_batch_size: int = 50

    # Answer sheet form the photos are read with (app/omr/layouts/<form>.json).
    sheet_form: str = "pronet-yks-1"
    max_image_bytes: int = 15 * MIB
    # Larger images are rejected before they are decoded (decompression bombs).
    image_max_pixels: int = 40_000_000
    # Share of a bubble that must be dark to count as marked; tuned with real photos.
    fill_threshold: float = 0.45
    # Laplacian variance below which a photo is refused as blurry; tuned with real photos.
    min_sharpness: float = 30.0
    read_scale: float = 0.5

    # Other services, called directly (not through the gateway). exam-analysis and user are asked
    # with the student's own token, so they apply their own rules (branch, own record).
    exam_analysis_url: str = "http://localhost:8001"
    user_service_url: str = "http://localhost:8080"
    file_service_url: str = "http://localhost:8004"
    http_timeout_seconds: float = 10.0
    # The file service accepts OMR_SHEET and OMR_RESULT only from this Keycloak client.
    oidc_token_url: str = "http://localhost:8180/realms/dershane/protocol/openid-connect/token"  # noqa: S105 - a URL
    file_client_id: str = "omr-service"
    file_client_secret: str | None = None

    # Tokens are verified locally with Keycloak's signing keys (JWKS), never by calling Keycloak.
    oidc_issuer: str = "http://localhost:8180/realms/dershane"
    oidc_jwks_url: str = "http://localhost:8180/realms/dershane/protocol/openid-connect/certs"
    # Shared by every backend service. Empty value disables audience verification (logged at startup).
    oidc_audience: str | None = "dershane-api"
    oidc_roles_claim: str = "realm_access.roles"
    # Public Keycloak client Swagger UI logs in with (authorization code + PKCE).
    oidc_swagger_client_id: str = "dershane-swagger"

    # Exporter endpoint and headers come from the standard OTEL_EXPORTER_OTLP_* variables.
    otel_enabled: bool = False

    @field_validator(
        "aws_endpoint_url", "sns_topic_arn", "oidc_audience", "file_client_secret", mode="before"
    )
    @classmethod
    def _empty_string_is_none(cls, value: object) -> object:
        return None if value == "" else value

    @property
    def swagger_enabled(self) -> bool:
        # CLAUDE.md: Swagger UI is open only in the local and dev environments.
        return self.environment in {"local", "dev"}

    @property
    def max_image_megabytes(self) -> int:
        return -(-self.max_image_bytes // MIB)

    @property
    def max_request_bytes(self) -> int:
        # The image plus room for the multipart framing and the exam id.
        return self.max_image_bytes + 64 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
