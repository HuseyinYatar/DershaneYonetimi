"""guardian link replica: which guardian may read a student's results

Copy of the user service's guardian-student links, fed by GuardianLinked and GuardianUnlinked. A
student has at most one guardian, so the student is the key. linked_at is when the change happened in
the user service (envelope occurredAt): events arrive unordered and an older one must not undo a newer
one.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-02 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "guardian_link_replica",
        sa.Column("student_id", sa.Uuid(), nullable=False),
        sa.Column("guardian_id", sa.Uuid(), nullable=False),
        sa.Column("linked_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("student_id", name=op.f("pk_guardian_link_replica")),
    )
    op.create_index(op.f("ix_guardian_link_replica_guardian_id"), "guardian_link_replica", ["guardian_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_guardian_link_replica_guardian_id"), table_name="guardian_link_replica")
    op.drop_table("guardian_link_replica")
