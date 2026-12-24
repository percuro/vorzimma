"""Amounts of money hidden on Today, chosen per account

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-24 09:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0004'
down_revision: Union[str, Sequence[str], None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Without a batch, here and below: SQLite changes the table in place, so the accounts are not
    # copied over while sessions and keys refer to them
    op.add_column('users', sa.Column('hide_amounts', sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('users', 'hide_amounts')
