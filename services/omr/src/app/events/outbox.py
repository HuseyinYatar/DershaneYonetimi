"""Events this service publishes, staged in the caller's transaction (CLAUDE.md: outbox).

Contracts: shared/events/envelope.schema.json and shared/events/omr/OmrResultReady.schema.json.
"""

import uuid
from datetime import datetime

import structlog
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy.orm import Session

from app.models import OutboxEvent
from app.models.base import utcnow
from app.observability.tracing import current_traceparent

logger = structlog.get_logger(__name__)

SOURCE = "omr"


class _CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class EventEnvelope(_CamelModel):
    event_id: uuid.UUID
    event_type: str
    schema_version: int = 1
    occurred_at: datetime
    source: str = SOURCE
    data: dict


class OmrResultReady(_CamelModel):
    """A student's answer sheet was read; the result line is in the file service (OMR_RESULT)."""

    mock_exam_id: uuid.UUID
    student_id: uuid.UUID
    result_file_id: uuid.UUID
    scanned_at: datetime


def add_event(session: Session, payload: OmrResultReady) -> uuid.UUID:
    """Stages the event; the relay publishes it after the transaction commits."""
    envelope = EventEnvelope(
        event_id=uuid.uuid4(),
        event_type=type(payload).__name__,
        occurred_at=utcnow(),
        data=payload.model_dump(mode="json", by_alias=True),
    )
    session.add(
        OutboxEvent(
            id=envelope.event_id,
            event_type=envelope.event_type,
            envelope=envelope.model_dump(mode="json", by_alias=True),
            traceparent=current_traceparent(),
        )
    )
    logger.info("outbox.event_staged", event_type=envelope.event_type, event_id=str(envelope.event_id))
    return envelope.event_id
