from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables (case-insensitive)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "exam-analysis"
    environment: str = "local"
    log_level: str = "INFO"

    database_url: str = "postgresql+psycopg://exam_analysis:exam_analysis@localhost:5432/exam_analysis"
    db_pool_size: int = 5

    # Empty value disables the cache; the service then reads straight from PostgreSQL.
    redis_url: str | None = "redis://localhost:6379/0"
    cache_ttl_seconds: int = 300

    # Points to Floci locally; left empty in production so boto3 talks to real AWS.
    aws_endpoint_url: str | None = None
    aws_region: str = "eu-central-1"
    optical_files_bucket: str = "exam-analysis-optical-files"
    max_upload_bytes: int = 10 * 1024 * 1024

    # Optical results scanned with a phone are stored in the file service (OMR_RESULT). The worker
    # downloads them as the exam-analysis-service account (Keycloak client credentials).
    # Empty FILE_SERVICE_URL: OMR jobs cannot be read and are retried, then fail.
    file_service_url: str | None = None
    file_service_timeout_seconds: float = 10.0
    oidc_token_url: str = "http://localhost:8180/realms/dershane/protocol/openid-connect/token"  # noqa: S105 - a URL
    file_client_id: str = "exam-analysis-service"
    file_client_secret: str | None = None
    # Optical format of the rows the optical reading service writes (seed/catalog.json).
    omr_optical_format_code: str = "omr-canonical-v2"
    # Wait before the 2nd, 3rd... try of a job whose file could not be fetched; after the last one the
    # job fails. Four delays = five tries.
    import_retry_delays_seconds: list[int] = [60, 300, 900, 3600]

    # Keycloak'a her seferinde sormadan JWT Token'ı kendi kendine doğrulaması ve içindeki bilgileri okuması
    oidc_issuer: str = "http://localhost:8180/realms/dershane"
    oidc_jwks_url: str = "http://localhost:8180/realms/dershane/protocol/openid-connect/certs"
    # Shared by every backend service (realm client mapper). Empty value disables audience
    # verification (logged as a warning at startup).
    oidc_audience: str | None = "dershane-api"
    oidc_roles_claim: str = "realm_access.roles"
    oidc_branch_claim: str = "branch_id"
    # Public Keycloak client Swagger UI logs in with (authorization code + PKCE).
    oidc_swagger_client_id: str = "dershane-swagger"

    sns_topic_arn: str | None = None
    outbox_relay_enabled: bool = False
    outbox_batch_size: int = 50

    # Queue subscribed to user-events (infra/terraform), read by the worker.
    # Looked up by name, so the same value works on Floci and AWS. Empty value disables consuming.
    sqs_queue_name: str | None = "exam-analysis-user-events"
    sqs_max_messages: int = 10
    # 0: an empty queue answers at once. Waiting here would delay new import jobs in the same loop,
    # which sleeps worker_poll_interval_seconds when it finds no work.
    sqs_wait_seconds: int = 0

    worker_poll_interval_seconds: float = 2.0
    worker_stale_job_timeout_seconds: int = 900
    worker_reaper_interval_seconds: float = 30.0
    worker_metrics_port: int = 9100
    worker_heartbeat_file: str = "/tmp/exam-analysis-worker-heartbeat"  # noqa: S108 - container-local file
    worker_heartbeat_max_age_seconds: int = 60

    # Exporter endpoint and headers come from the standard OTEL_EXPORTER_OTLP_* variables.
    otel_enabled: bool = False

    @field_validator(
        "redis_url",
        "aws_endpoint_url",
        "oidc_audience",
        "sns_topic_arn",
        "sqs_queue_name",
        "file_service_url",
        "file_client_secret",
        mode="before",
    )
    @classmethod
    def _empty_string_is_none(cls, value: object) -> object:
        return None if value == "" else value


@lru_cache
def get_settings() -> Settings:
    return Settings()
