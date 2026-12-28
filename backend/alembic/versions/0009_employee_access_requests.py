"""employee access requests and user avatar

Revision ID: 0009_employee_access_requests
Revises: 0008_monitoring_reports_governance
Create Date: 2026-12-27
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0009_employee_access_requests"
down_revision: Union[str, Sequence[str], None] = "0008_monitoring_reports_governance"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("avatar_data", sa.Text(), nullable=True))

    op.create_table(
        "access_requests",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=160), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("requested_role", sa.String(length=64), nullable=False),
        sa.Column("department_note", sa.String(length=280), nullable=True),
        sa.Column("avatar_data", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("reviewed_by", sa.String(length=36), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.String(length=280), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_access_requests_organization_id", "access_requests", ["organization_id"], unique=False)
    op.create_index("ix_access_requests_email", "access_requests", ["email"], unique=False)
    op.create_index("ix_access_req_org_status", "access_requests", ["organization_id", "status"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_access_req_org_status", table_name="access_requests")
    op.drop_index("ix_access_requests_email", table_name="access_requests")
    op.drop_index("ix_access_requests_organization_id", table_name="access_requests")
    op.drop_table("access_requests")
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("avatar_data")
