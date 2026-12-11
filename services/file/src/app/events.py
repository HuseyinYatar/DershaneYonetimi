"""Consumes PhotoAttached (shared/events/messaging/) and confirms the chat photo.

A message is deleted from the queue only after the change is committed; anything that fails stays,
is retried and ends in the DLQ. No processed-event table: confirming twice changes nothing, so a
duplicate delivery needs no bookkeeping.
"""

import uuid
from dataclasses import dataclass
from typing import Any

import structlog
from opentelemetry import trace
from opentelemetry.propagate import extract
from pydantic import BaseModel, ConfigDict, ValidationError
from pydantic.alias_generators import to_camel
from sqlalchemy import update
from sqlalchemy.orm import Session, sessionmaker

from app.models import StoredFile
from app.models.enums import FilePurpose, FileStatus
from app.observability.metrics import APPLICATION, FILE_EVENTS

logger = structlog.get_logger(__name__)
tracer = trace.get_tracer(__name__)

PHOTO_ATTACHED = "PhotoAttached"


class _EventModel(BaseModel):
    # Consumers ignore unknown fields (shared/events/README.md).
    model_config = ConfigDict(alias_generator=to_camel, extra="ignore")


class EventEnvelope(_EventModel):
    event_id: uuid.UUID
    event_type: str
    schema_version: int
    data: dict[str, Any]


class PhotoAttached(_EventModel):
    file_id: uuid.UUID
    message_id: uuid.UUID


@dataclass(frozen=True)
class QueueMessage:
    body: str  # raw message delivery: the producer's envelope as is
    receipt_handle: str
    traceparent: str | None


class SqsQueue:
    def __init__(self, client: Any, queue_url: str, max_messages: int, wait_seconds: int) -> None:
        self._client = client
        self._queue_url = queue_url
        self._max_messages = max_messages
        self._wait_seconds = wait_seconds

    def receive(self) -> list[QueueMessage]:
        response = self._client.receive_message(
            QueueUrl=self._queue_url,
            MaxNumberOfMessages=self._max_messages,
            WaitTimeSeconds=self._wait_seconds,
            MessageAttributeNames=["All"],
        )
        return [
            QueueMessage(
                body=raw["Body"],
                receipt_handle=raw["ReceiptHandle"],
                traceparent=raw.get("MessageAttributes", {}).get("traceparent", {}).get("StringValue"),
            )
            for raw in response.get("Messages", [])
        ]

    def delete(self, message: QueueMessage) -> None:
        self._client.delete_message(QueueUrl=self._queue_url, ReceiptHandle=message.receipt_handle)


def handle(session_factory: sessionmaker[Session], message: QueueMessage) -> bool:
    """Applies one message. True: done, delete it. False: leave it for a retry and then the DLQ."""
    try:
        envelope = EventEnvelope.model_validate_json(message.body)
        if envelope.event_type != PHOTO_ATTACHED:
            # The subscription filter should keep these out.
            _count("skipped")
            logger.warning("event.skipped", reason="unknown_type", event_id=str(envelope.event_id))
            return True
        if envelope.schema_version != 1:
            _count("invalid")
            logger.error("event.invalid", reason="schema_version", event_id=str(envelope.event_id))
            return False
        photo = PhotoAttached.model_validate(envelope.data)
    except ValidationError as exc:
        _count("invalid")
        # Field names and error types only, never the values.
        logger.error("event.invalid", reason="validation", fields=[e["loc"] for e in exc.errors()])
        return False

    context = extract({"traceparent": message.traceparent} if message.traceparent else {})
    with (
        tracer.start_as_current_span(f"consume {PHOTO_ATTACHED}", context=context),
        session_factory() as session,
    ):
        confirmed = session.execute(
            update(StoredFile)
            .where(StoredFile.id == photo.file_id, StoredFile.purpose == FilePurpose.MESSAGE_PHOTO)
            .values(status=FileStatus.CONFIRMED)
            .returning(StoredFile.id)
        ).first()
        session.commit()

    ids = {
        "event_id": str(envelope.event_id),
        "file_id": str(photo.file_id),
        "message_id": str(photo.message_id),
    }
    if confirmed is None:
        # The photo is stored before its message, so it was deleted already (event later than the
        # retention) or never existed. Retrying cannot bring it back.
        _count("unknown_file")
        logger.error("file.confirm_failed", reason="no_such_chat_photo", **ids)
    else:
        _count("confirmed")
        logger.info("file.confirmed", **ids)
    return True


def consume_batch(session_factory: sessionmaker[Session], queue: SqsQueue) -> int:
    messages = queue.receive()
    for message in messages:
        try:
            if handle(session_factory, message):
                queue.delete(message)
        except Exception:
            # e.g. the database is unreachable: the message becomes visible again.
            _count("failed")
            logger.exception("event.failed")
    return len(messages)


def _count(outcome: str) -> None:
    FILE_EVENTS.labels(application=APPLICATION, outcome=outcome).inc()
