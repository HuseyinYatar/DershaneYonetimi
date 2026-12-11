"""Queue worker: `python -m app.worker`. Same image as the API, separate Deployment."""

import signal
import sys
import threading

import structlog
from prometheus_client import start_http_server

from app.aws import create_sqs_client
from app.config import get_settings
from app.db import get_engine, get_session_factory
from app.events import SqsQueue, consume_batch
from app.observability.logging import configure_logging
from app.observability.tracing import configure_tracing

logger = structlog.get_logger(__name__)


def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level, f"{settings.service_name}-worker", settings.environment)
    if settings.sqs_queue_name is None:
        logger.error("worker.not_started", reason="sqs_queue_name_empty")
        sys.exit(1)
    configure_tracing(settings, engine=get_engine())
    start_http_server(settings.worker_metrics_port)

    client = create_sqs_client(settings)
    # Fails (and the container restarts) until floci-init / Terraform has created the queue.
    url = client.get_queue_url(QueueName=settings.sqs_queue_name)["QueueUrl"]
    queue = SqsQueue(client, url, settings.sqs_max_messages, settings.sqs_wait_seconds)

    stop = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    logger.info("worker.started", queue_name=settings.sqs_queue_name)
    while not stop.is_set():
        try:
            consume_batch(get_session_factory(), queue)
        except Exception:
            logger.exception("worker.loop_failed")
            stop.wait(5)
    logger.info("worker.stopped")


if __name__ == "__main__":
    main()
