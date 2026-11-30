"""omr imports: exam code and scan deadline, retries of import jobs

Students scan their answer sheets with the phone; the optical reading service uploads the result to
the file service and announces it with OmrResultReady. An exam carries the code printed on its
sheets and the last moment scanning is accepted. Import jobs are retried when the file cannot be
fetched, and one file becomes at most one job.

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-30 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("mock_exam", sa.Column("code", sa.String(32), nullable=True))
    # Existing exams get a code from their id; admins may change it.
    op.execute("UPDATE mock_exam SET code = upper(substr(replace(id::text, '-', ''), 1, 8))")
    op.alter_column("mock_exam", "code", nullable=False)
    op.add_column("mock_exam", sa.Column("scan_deadline", sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint(op.f("uq_mock_exam_branch_id_code"), "mock_exam", ["branch_id", "code"])

    op.add_column("import_job", sa.Column("attempts", sa.Integer(), server_default="0", nullable=False))
    op.alter_column("import_job", "attempts", server_default=None)
    op.add_column("import_job", sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint(op.f("uq_import_job_file_id"), "import_job", ["file_id"])


def downgrade() -> None:
    op.drop_constraint(op.f("uq_import_job_file_id"), "import_job", type_="unique")
    op.drop_column("import_job", "next_attempt_at")
    op.drop_column("import_job", "attempts")
    op.drop_constraint(op.f("uq_mock_exam_branch_id_code"), "mock_exam", type_="unique")
    op.drop_column("mock_exam", "scan_deadline")
    op.drop_column("mock_exam", "code")
