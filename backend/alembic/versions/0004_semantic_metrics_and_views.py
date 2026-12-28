"""semantic metrics and saved views tables

Revision ID: 0004_semantic_metrics_and_views
Revises: 0003_profiling_quality_mapping_etl
Create Date: 2026-12-25
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0004_semantic_metrics_and_views"
down_revision: Union[str, Sequence[str], None] = "0003_profiling_quality_mapping_etl"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "metric_definitions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("metric_key", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("formula", sa.Text(), nullable=False),
        sa.Column("required_fields_json", sa.Text(), nullable=False),
        sa.Column("unit", sa.String(length=32), nullable=False),
        sa.Column("grain", sa.String(length=40), nullable=False),
        sa.Column("owner", sa.String(length=120), nullable=False),
        sa.Column("approval_status", sa.String(length=32), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("workspace_id", "metric_key", name="uq_metric_ws_key"),
    )
    op.create_index("ix_metric_definitions_organization_id", "metric_definitions", ["organization_id"], unique=False)
    op.create_index("ix_metric_definitions_workspace_id", "metric_definitions", ["workspace_id"], unique=False)

    op.create_table(
        "saved_dashboard_views",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("domain", sa.String(length=40), nullable=False),
        sa.Column("filters_json", sa.Text(), nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_saved_view_ws", "saved_dashboard_views", ["workspace_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_saved_view_ws", table_name="saved_dashboard_views")
    op.drop_table("saved_dashboard_views")
    op.drop_index("ix_metric_definitions_workspace_id", table_name="metric_definitions")
    op.drop_index("ix_metric_definitions_organization_id", table_name="metric_definitions")
    op.drop_table("metric_definitions")
