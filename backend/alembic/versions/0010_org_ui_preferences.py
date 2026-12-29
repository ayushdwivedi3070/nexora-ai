"""organization ui preferences and wallpaper sync

Revision ID: 0010_org_ui_preferences
Revises: 0009_employee_access_requests
Create Date: 2026-12-29
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0010_org_ui_preferences"
down_revision: Union[str, Sequence[str], None] = "0009_employee_access_requests"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("organizations") as batch_op:
        batch_op.add_column(sa.Column("ui_preferences_json", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("wallpaper_data", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("organizations") as batch_op:
        batch_op.drop_column("wallpaper_data")
        batch_op.drop_column("ui_preferences_json")
