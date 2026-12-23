"""The picture behind Today, chosen per account

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-23 09:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0003'
down_revision: Union[str, Sequence[str], None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Without a batch, here and below: SQLite changes the table in place, so the accounts are not
    # copied over while sessions and keys refer to them
    op.add_column('users', sa.Column('backdrop', sa.String(length=16), server_default='mountains', nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('users', 'backdrop')
