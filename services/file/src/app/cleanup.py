"""Deletes chat photos that never became part of a message: `python -m app.cleanup` (CronJob).

Only MESSAGE_PHOTO files can be PENDING; the other purposes have no confirming consumer.
"""

from datetime import timedelta

import structlog
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

from app.aws import create_presign_client, create_s3_client
from app.config import get_settings
from app.db import get_session_factory
from app.files.storage import FileStorage, S3FileStorage
from app.models import FileAccess, StoredFile
from app.models.base import utcnow
from app.models.enums import FilePurpose, FileStatus
from app.observability.logging import configure_logging

logger = structlog.get_logger(__name__)


def purge_orphans(session_factory: sessionmaker[Session], storage: FileStorage, retention_days: int) -> int:
    """One file per transaction. A failure stops the run; the rest is picked up by the next one."""
    cutoff = utcnow() - timedelta(days=retention_days)
    deleted = 0
    while True:
        with session_factory() as session:
            # The lock keeps a confirmation that arrives now waiting until the row is gone.
            file_id = session.scalar(
                select(StoredFile.id)
                .where(
                    StoredFile.status == FileStatus.PENDING,
                    StoredFile.purpose == FilePurpose.MESSAGE_PHOTO,
                    StoredFile.created_at < cutoff,
                )
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            if file_id is None:
                return deleted
            # S3 first: if the commit then fails the row stays and the next run tries again.
            storage.delete(file_id)
            session.execute(delete(FileAccess).where(FileAccess.file_id == file_id))
            session.execute(delete(StoredFile).where(StoredFile.id == file_id))
            session.commit()
        deleted += 1
        logger.info("file.orphan_deleted", file_id=str(file_id))


def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level, f"{settings.service_name}-cleanup", settings.environment)
    storage = S3FileStorage(
        create_s3_client(settings), create_presign_client(settings), settings.files_bucket
    )
    deleted = purge_orphans(get_session_factory(), storage, settings.pending_retention_days)
    if deleted:
        logger.info("cleanup.finished", deleted=deleted)
    else:
        logger.debug("cleanup.nothing_to_delete")


if __name__ == "__main__":
    main()
