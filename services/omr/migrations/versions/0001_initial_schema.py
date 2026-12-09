"""Initial schema: read answer sheets and the outbox of OmrResultReady events.

Revision ID: 0001
Revises:
Create Date: 2026-12-06
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "scan",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("student_id", sa.Uuid(), nullable=False),
        sa.Column("mock_exam_id", sa.Uuid(), nullable=False),
        sa.Column("sheet_file_id", sa.Uuid(), nullable=False),
        sa.Column("result_file_id", sa.Uuid(), nullable=False),
        sa.Column("exam_type", sa.String(length=16), nullable=False),
        sa.Column("booklet", sa.String(length=1), nullable=False),
        sa.Column("marked_count", sa.Integer(), nullable=False),
        sa.Column("multiple_count", sa.Integer(), nullable=False),
        sa.Column("scanned_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_scan")),
        sa.UniqueConstraint("result_file_id", name=op.f("uq_scan_result_file_id")),
    )
    op.create_index(op.f("ix_scan_student_id"), "scan", ["student_id"])
    op.create_index(op.f("ix_scan_mock_exam_id"), "scan", ["mock_exam_id"])
    op.create_table(
        "outbox_event",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_type", sa.String(length=100), nullable=False),
        sa.Column("envelope", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("traceparent", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_outbox_event")),
    )
    op.create_index(
        "ix_outbox_event_unpublished",
        "outbox_event",
        ["created_at"],
        postgresql_where=sa.text("published_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_outbox_event_unpublished", table_name="outbox_event")
    op.drop_table("outbox_event")
    op.drop_index(op.f("ix_scan_mock_exam_id"), table_name="scan")
    op.drop_index(op.f("ix_scan_student_id"), table_name="scan")
    op.drop_table("scan")
