"""PhotoAttached confirms a chat photo; photos never confirmed are deleted after the retention."""

import json
import os
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import select, text

from app.cleanup import purge_orphans
from app.events import PhotoAttached, QueueMessage, consume_batch
from app.files.storage import InMemoryFileStorage
from app.models import FileAccess, StoredFile
from app.models.base import utcnow
from app.models.enums import FileKind, FilePurpose, FileStatus

pytestmark = pytest.mark.integration

SCHEMA = Path(__file__).parents[4] / "shared" / "events" / "messaging" / "PhotoAttached.schema.json"


class FakeQueue:
    def __init__(self, *bodies: str) -> None:
        self.messages = [QueueMessage(body, f"receipt-{i}", None) for i, body in enumerate(bodies)]
        self.deleted: list[QueueMessage] = []

    def receive(self) -> list[QueueMessage]:
        return self.messages

    def delete(self, message: QueueMessage) -> None:
        self.deleted.append(message)


def event(file_id: uuid.UUID, event_type: str = "PhotoAttached") -> str:
    return json.dumps(
        {
            "eventId": str(uuid.uuid4()),
            "eventType": event_type,
            "schemaVersion": 1,
            "occurredAt": "2026-12-10T09:00:00Z",
            "source": "messaging",
            "data": {
                "fileId": str(file_id),
                "messageId": str(uuid.uuid4()),
                "conversationId": str(uuid.uuid4()),
                "attachedAt": "2026-12-10T09:00:00Z",
            },
        }
    )


def add_file(
    session_factory,
    storage: InMemoryFileStorage,
    *,
    purpose: FilePurpose = FilePurpose.MESSAGE_PHOTO,
    status: FileStatus = FileStatus.PENDING,
    age_days: int = 0,
) -> uuid.UUID:
    file_id = uuid.uuid4()
    with session_factory() as session:
        session.add(
            StoredFile(
                id=file_id,
                purpose=purpose,
                owner_id=uuid.uuid4(),
                kind=FileKind.PNG,
                size_bytes=1,
                file_name="photo",
                source_sha256="0" * 64,
                status=status,
                created_at=utcnow() - timedelta(days=age_days),
            )
        )
        session.flush()
        session.add(FileAccess(file_id=file_id, user_id=uuid.uuid4()))
        session.commit()
    storage.put(file_id, b"x", "image/png")
    return file_id


def status_of(session_factory, file_id: uuid.UUID) -> FileStatus | None:
    with session_factory() as session:
        return session.scalar(select(StoredFile.status).where(StoredFile.id == file_id))


def test_the_event_confirms_the_photo_and_a_duplicate_is_harmless(session_factory) -> None:
    file_id = add_file(session_factory, InMemoryFileStorage())
    queue = FakeQueue(event(file_id), event(file_id))

    consume_batch(session_factory, queue)

    assert status_of(session_factory, file_id) == FileStatus.CONFIRMED
    assert len(queue.deleted) == 2


def test_a_broken_message_stays_for_the_dlq_and_a_useless_one_is_deleted(session_factory) -> None:
    homework = add_file(
        session_factory, InMemoryFileStorage(), purpose=FilePurpose.SUBMISSION, status=FileStatus.PENDING
    )
    queue = FakeQueue(
        "not json",
        event(homework),  # not a chat photo: nothing to confirm
        event(uuid.uuid4(), "NewMessage"),
    )

    consume_batch(session_factory, queue)

    assert [m.receipt_handle for m in queue.deleted] == ["receipt-1", "receipt-2"]
    assert status_of(session_factory, homework) == FileStatus.PENDING


def test_only_old_unconfirmed_chat_photos_are_deleted(session_factory) -> None:
    storage = InMemoryFileStorage()
    orphan = add_file(session_factory, storage, age_days=8)
    recent = add_file(session_factory, storage, age_days=6)
    in_use = add_file(session_factory, storage, status=FileStatus.CONFIRMED, age_days=30)
    homework = add_file(session_factory, storage, purpose=FilePurpose.SUBMISSION, age_days=30)

    assert purge_orphans(session_factory, storage, retention_days=7) == 1

    assert status_of(session_factory, orphan) is None
    assert set(storage.files) == {recent, in_use, homework}


def test_files_stored_before_the_status_column_stay_in_use(session_factory, migrated_database: str) -> None:
    config = Config(os.path.join(Path(__file__).parents[2], "alembic.ini"))
    config.attributes["database_url"] = migrated_database
    config.attributes["configure_logger"] = False
    command.downgrade(config, "0002")
    file_id = uuid.uuid4()
    try:
        with session_factory() as session:
            session.execute(
                text(
                    "INSERT INTO file (id, purpose, owner_id, kind, size_bytes, file_name, source_sha256,"
                    " created_at) VALUES (:id, 'MESSAGE_PHOTO', :id, 'PNG', 1, 'photo', :sha, now())"
                ),
                {"id": file_id, "sha": "0" * 64},
            )
            session.commit()
    finally:
        command.upgrade(config, "head")

    assert status_of(session_factory, file_id) == FileStatus.CONFIRMED


def test_the_consumed_fields_are_in_the_shared_schema() -> None:
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    consumed = {field.alias for field in PhotoAttached.model_fields.values()}

    assert consumed <= set(schema["required"])
