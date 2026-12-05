"""add user.job_title

Revision ID: b8d4f0e2a3c5
Revises: a7c3e9d1f2b4
Create Date: 2026-12-05 00:00:00.000000

axi: each person's job title, set by an admin in Admin → Users. It signs the
emails and documents axi drafts ({planner_title}). A column, not user.info,
because any signed-in user can write their own info.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'b8d4f0e2a3c5'
down_revision: Union[str, None] = 'a7c3e9d1f2b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('user', sa.Column('job_title', sa.String(length=100), nullable=True))


def downgrade() -> None:
    op.drop_column('user', 'job_title')
