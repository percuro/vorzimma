"""Apps connected by confirming it there, instead of a key copied by hand

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-28 18:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0005'
down_revision: Union[str, Sequence[str], None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # All empty for the keys that are there: they were entered by hand and stay as they are
    op.add_column('source_keys', sa.Column('scopes', sa.String(length=200), nullable=True))
    op.add_column('source_keys', sa.Column('group_id', sa.Integer(), nullable=True))
    op.add_column('source_keys', sa.Column('group_name', sa.String(length=100), nullable=True))
    op.add_column('source_keys', sa.Column('account_name', sa.String(length=100), nullable=True))
    op.create_table('source_connections',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('state_hash', sa.String(length=64), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('source_id', sa.Integer(), nullable=False),
    sa.Column('verifier', sa.Text(), nullable=False),
    sa.Column('expires_at', sa.DateTime(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.ForeignKeyConstraint(['source_id'], ['sources.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_source_connections_source_id'), 'source_connections', ['source_id'], unique=False)
    op.create_index(op.f('ix_source_connections_state_hash'), 'source_connections', ['state_hash'], unique=True)
    op.create_index(op.f('ix_source_connections_user_id'), 'source_connections', ['user_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('source_connections')
    # A version without this column reads every key as one for the app's own holder: a connected key
    # of kochma or machma would lie there unused, one of fahrma would read another household
    op.execute('DELETE FROM source_keys WHERE scopes IS NOT NULL')
    op.drop_column('source_keys', 'account_name')
    op.drop_column('source_keys', 'group_name')
    op.drop_column('source_keys', 'group_id')
    op.drop_column('source_keys', 'scopes')
