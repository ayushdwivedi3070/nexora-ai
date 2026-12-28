"""investigations recommendations and scenarios

Revision ID: 0007_decisions_investigations_scenarios
Revises: 0006_ai_copilot
Create Date: 2026-12-25
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0007_decisions_investigations_scenarios"
down_revision: Union[str, Sequence[str], None] = "0006_ai_copilot"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "investigations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("business_question", sa.Text(), nullable=False),
        sa.Column("metric_key", sa.String(length=80), nullable=False),
        sa.Column("date_from", sa.String(length=20), nullable=False),
        sa.Column("date_to", sa.String(length=20), nullable=False),
        sa.Column("compare_from", sa.String(length=20), nullable=False),
        sa.Column("compare_to", sa.String(length=20), nullable=False),
        sa.Column("observed_change_json", sa.Text(), nullable=False),
        sa.Column("contributing_segments_json", sa.Text(), nullable=False),
        sa.Column("statistical_summary_json", sa.Text(), nullable=False),
        sa.Column("limitations_text", sa.Text(), nullable=False),
        sa.Column("confidence_label", sa.String(length=32), nullable=False),
        sa.Column("analyst_notes", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_inv_org_ws", "investigations", ["organization_id", "workspace_id"], unique=False)

    op.create_table(
        "recommendations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("investigation_id", sa.String(length=36), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("business_area", sa.String(length=80), nullable=False),
        sa.Column("priority", sa.String(length=24), nullable=False),
        sa.Column("expected_impact_text", sa.Text(), nullable=False),
        sa.Column("assumptions_text", sa.Text(), nullable=False),
        sa.Column("confidence_label", sa.String(length=32), nullable=False),
        sa.Column("owner_name", sa.String(length=120), nullable=False),
        sa.Column("due_date", sa.String(length=20), nullable=True),
        sa.Column("approval_status", sa.String(length=32), nullable=False),
        sa.Column("execution_status", sa.String(length=32), nullable=False),
        sa.Column("approved_by", sa.String(length=36), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decision_notes", sa.Text(), nullable=True),
        sa.Column("created_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["investigation_id"], ["investigations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_rec_org_ws", "recommendations", ["organization_id", "workspace_id"], unique=False)

    op.create_table(
        "business_scenarios",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("method_label", sa.String(length=64), nullable=False),
        sa.Column("inputs_json", sa.Text(), nullable=False),
        sa.Column("baseline_json", sa.Text(), nullable=False),
        sa.Column("projected_json", sa.Text(), nullable=False),
        sa.Column("assumptions_text", sa.Text(), nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_scen_org_ws", "business_scenarios", ["organization_id", "workspace_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_scen_org_ws", table_name="business_scenarios")
    op.drop_table("business_scenarios")
    op.drop_index("ix_rec_org_ws", table_name="recommendations")
    op.drop_table("recommendations")
    op.drop_index("ix_inv_org_ws", table_name="investigations")
    op.drop_table("investigations")
