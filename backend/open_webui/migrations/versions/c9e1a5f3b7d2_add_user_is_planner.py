"""add user.is_planner

Revision ID: c9e1a5f3b7d2
Revises: b8d4f0e2a3c5
Create Date: 2026-12-06 00:00:00.000000

axi: the Planner switch in Admin → Users. A planner appears in "On behalf
of" when sending client emails; a job title alone does not make one
(welcome email spec §5.5a). Admin-set only, like xplan_access.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c9e1a5f3b7d2'
down_revision: Union[str, None] = 'b8d4f0e2a3c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('user', sa.Column('is_planner', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column('user', 'is_planner')
