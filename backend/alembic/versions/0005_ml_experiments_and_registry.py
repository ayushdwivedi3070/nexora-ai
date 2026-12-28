"""ml experiments registry and prediction logs

Revision ID: 0005_ml_experiments_and_registry
Revises: 0004_semantic_metrics_and_views
Create Date: 2026-12-25
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0005_ml_experiments_and_registry"
down_revision: Union[str, Sequence[str], None] = "0004_semantic_metrics_and_views"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ml_experiments",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("dataset_id", sa.String(length=36), nullable=False),
        sa.Column("use_case", sa.String(length=64), nullable=False),
        sa.Column("problem_type", sa.String(length=32), nullable=False),
        sa.Column("target_column", sa.String(length=120), nullable=True),
        sa.Column("features_json", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("readiness_json", sa.Text(), nullable=False),
        sa.Column("baseline_metrics_json", sa.Text(), nullable=False),
        sa.Column("candidate_metrics_json", sa.Text(), nullable=False),
        sa.Column("feature_importance_json", sa.Text(), nullable=False),
        sa.Column("limitations_text", sa.Text(), nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["dataset_id"], ["datasets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_mlexp_org_ws", "ml_experiments", ["organization_id", "workspace_id"], unique=False)

    op.create_table(
        "ml_model_versions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("experiment_id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("use_case", sa.String(length=64), nullable=False),
        sa.Column("problem_type", sa.String(length=32), nullable=False),
        sa.Column("algorithm", sa.String(length=80), nullable=False),
        sa.Column("target_column", sa.String(length=120), nullable=True),
        sa.Column("features_json", sa.Text(), nullable=False),
        sa.Column("metrics_json", sa.Text(), nullable=False),
        sa.Column("artifact_path", sa.String(length=512), nullable=False),
        sa.Column("approval_status", sa.String(length=32), nullable=False),
        sa.Column("model_card_json", sa.Text(), nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["experiment_id"], ["ml_experiments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_mlmodel_org_ws", "ml_model_versions", ["organization_id", "workspace_id"], unique=False)

    op.create_table(
        "ml_prediction_logs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("model_version_id", sa.String(length=36), nullable=False),
        sa.Column("input_summary_json", sa.Text(), nullable=False),
        sa.Column("prediction_json", sa.Text(), nullable=False),
        sa.Column("is_estimate", sa.Boolean(), nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["model_version_id"], ["ml_model_versions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_mlpred_model", "ml_prediction_logs", ["model_version_id", "created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_mlpred_model", table_name="ml_prediction_logs")
    op.drop_table("ml_prediction_logs")
    op.drop_index("ix_mlmodel_org_ws", table_name="ml_model_versions")
    op.drop_table("ml_model_versions")
    op.drop_index("ix_mlexp_org_ws", table_name="ml_experiments")
    op.drop_table("ml_experiments")
