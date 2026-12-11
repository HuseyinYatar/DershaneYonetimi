"""File status: a chat photo is PENDING until the messaging service reports it as part of a message.

Existing rows become CONFIRMED through the column default: no event will ever arrive for them.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("file", sa.Column("status", sa.String(32), nullable=False, server_default="CONFIRMED"))
    op.create_check_constraint(op.f("ck_file_file_status"), "file", "status IN ('PENDING', 'CONFIRMED')")
    op.create_index(
        "ix_file_pending_created_at", "file", ["created_at"], postgresql_where=sa.text("status = 'PENDING'")
    )


def downgrade() -> None:
    op.drop_index("ix_file_pending_created_at", "file")
    op.drop_constraint(op.f("ck_file_file_status"), "file", type_="check")
    op.drop_column("file", "status")
