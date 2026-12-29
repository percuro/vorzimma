"""One invitation for all apps: which apps come with it, and who may join them

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-29 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0008'
down_revision: Union[str, Sequence[str], None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Empty for the invitations that are open: they lead into this app only, as before
    op.add_column('invitations', sa.Column('source_ids', sa.String(length=200), nullable=True))
    op.create_table('source_invites',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('source_id', sa.Integer(), nullable=False),
    sa.Column('inviter_id', sa.Integer(), nullable=False),
    sa.Column('attempts', sa.Integer(), server_default='0', nullable=False),
    sa.Column('link', sa.Text(), nullable=True),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.ForeignKeyConstraint(['inviter_id'], ['users.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['source_id'], ['sources.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'source_id', name='uq_source_invites_user_source')
    )
    op.create_index(op.f('ix_source_invites_inviter_id'), 'source_invites', ['inviter_id'], unique=False)
    op.create_index(op.f('ix_source_invites_source_id'), 'source_invites', ['source_id'], unique=False)
    op.create_index(op.f('ix_source_invites_user_id'), 'source_invites', ['user_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('source_invites')
    op.drop_column('invitations', 'source_ids')
