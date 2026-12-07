import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import boto3
import structlog
from fastapi import FastAPI
from prometheus_client import make_asgi_app

from app.api.exception_handlers import register_exception_handlers
from app.api.middleware import BodySizeLimitMiddleware, RequestContextMiddleware
from app.api.openapi import install_keycloak_login, swagger_ui_oauth
from app.api.routers import health, scans
from app.config import Settings, get_settings
from app.db import get_engine, get_session_factory
from app.events.publisher import SnsEventPublisher
from app.events.relay import OutboxRelay
from app.observability.logging import configure_logging
from app.observability.tracing import configure_tracing

logger = structlog.get_logger(__name__)
API_PREFIX = "/api/v1"


def _run_relay(settings: Settings, stop: threading.Event) -> None:
    """Sends staged OmrResultReady events to SNS until the app stops.

    The service has no worker of its own: one small loop in each API pod is enough, and SKIP LOCKED
    keeps two pods from sending the same row at once.
    """
    sns = boto3.client("sns", endpoint_url=settings.aws_endpoint_url, region_name=settings.aws_region)
    assert settings.sns_topic_arn is not None
    relay = OutboxRelay(
        get_session_factory(), SnsEventPublisher(sns, settings.sns_topic_arn), settings.outbox_batch_size
    )
    while not stop.is_set():
        try:
            busy = relay.relay_batch() > 0
        except Exception:
            logger.exception("outbox.relay_failed")
            busy = False
        if not busy:
            stop.wait(settings.outbox_relay_interval_seconds)


def create_app(app_settings: Settings | None = None) -> FastAPI:
    """Application factory: `uvicorn app.main:create_app --factory`."""
    app_settings = app_settings or get_settings()
    configure_logging(app_settings.log_level, app_settings.service_name, app_settings.environment)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        logger.info("service.started", environment=app_settings.environment)
        stop = threading.Event()
        relay = None
        if app_settings.sns_topic_arn is None:
            logger.warning(
                "outbox.relay_disabled", reason="sns_topic_arn_empty", effect="events stay in outbox_event"
            )
        else:
            relay = threading.Thread(
                target=_run_relay, args=(app_settings, stop), name="outbox-relay", daemon=True
            )
            relay.start()
        yield
        logger.info("service.stopping")
        stop.set()
        if relay is not None:
            relay.join(timeout=10)

    if not app_settings.swagger_enabled:
        logger.info("swagger.disabled", environment=app_settings.environment)
    app = FastAPI(
        title="omr",
        description="Reads photographed answer sheets for exam-analysis",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if app_settings.swagger_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if app_settings.swagger_enabled else None,
        swagger_ui_init_oauth=swagger_ui_oauth(app_settings),
    )
    # Added last = outermost: the request context wraps the size limit, so a 413 is logged too.
    app.add_middleware(
        BodySizeLimitMiddleware,
        max_bytes=app_settings.max_request_bytes,
        max_image_megabytes=app_settings.max_image_megabytes,
    )
    app.add_middleware(RequestContextMiddleware)
    register_exception_handlers(app)

    app.include_router(health.router)
    app.include_router(scans.router, prefix=API_PREFIX)
    app.mount("/metrics", make_asgi_app())
    install_keycloak_login(app, app_settings)

    configure_tracing(app_settings, app=app, engine=get_engine())
    return app
