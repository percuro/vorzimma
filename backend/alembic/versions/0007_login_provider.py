"""This app as a login provider for others: the apps, the sign-ins, the signing keys

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-28 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0007'
down_revision: Union[str, Sequence[str], None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('users', sa.Column('subject', sa.String(length=36), nullable=True))
    op.create_index(op.f('ix_users_subject'), 'users', ['subject'], unique=True)
    # A login through another provider may have gone through without asking the person
    op.add_column('user_sessions', sa.Column('proven', sa.Boolean(), server_default=sa.text('1'), nullable=False))
    op.execute("UPDATE user_sessions SET proven = 0 WHERE auth_method = 'oidc'")
    op.create_table('provider_clients',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('client_id', sa.String(length=64), nullable=False),
    sa.Column('name', sa.String(length=80), nullable=False),
    sa.Column('secret_hash', sa.String(length=64), nullable=False),
    sa.Column('redirect_uri', sa.String(length=500), nullable=False),
    sa.Column('requires_pkce', sa.Boolean(), server_default=sa.text('1'), nullable=False),
    sa.Column('source_id', sa.Integer(), nullable=True),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('last_used_at', sa.DateTime(), nullable=True),
    sa.ForeignKeyConstraint(['source_id'], ['sources.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_provider_clients_client_id'), 'provider_clients', ['client_id'], unique=True)
    op.create_index(op.f('ix_provider_clients_source_id'), 'provider_clients', ['source_id'], unique=True)
    op.create_table('provider_grants',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('client_id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('session_id', sa.Integer(), nullable=False),
    sa.Column('code_hash', sa.String(length=64), nullable=False),
    sa.Column('code_expires_at', sa.DateTime(), nullable=False),
    sa.Column('used_at', sa.DateTime(), nullable=True),
    sa.Column('redirect_uri', sa.String(length=500), nullable=False),
    sa.Column('code_challenge', sa.String(length=64), nullable=True),
    sa.Column('nonce', sa.String(length=500), nullable=True),
    sa.Column('scope', sa.String(length=200), nullable=False),
    sa.Column('auth_time', sa.DateTime(), nullable=False),
    sa.Column('token_hash', sa.String(length=64), nullable=True),
    sa.Column('token_expires_at', sa.DateTime(), nullable=True),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.ForeignKeyConstraint(['client_id'], ['provider_clients.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['session_id'], ['user_sessions.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_provider_grants_client_id'), 'provider_grants', ['client_id'], unique=False)
    op.create_index(op.f('ix_provider_grants_code_hash'), 'provider_grants', ['code_hash'], unique=True)
    op.create_index(op.f('ix_provider_grants_session_id'), 'provider_grants', ['session_id'], unique=False)
    op.create_index(op.f('ix_provider_grants_token_hash'), 'provider_grants', ['token_hash'], unique=True)
    op.create_index(op.f('ix_provider_grants_user_id'), 'provider_grants', ['user_id'], unique=False)
    op.create_table('provider_keys',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('kid', sa.String(length=64), nullable=False),
    sa.Column('secret', sa.Text(), nullable=False),
    sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('kid')
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('provider_keys')
    op.drop_table('provider_grants')
    op.drop_table('provider_clients')
    op.drop_column('user_sessions', 'proven')
    op.drop_index(op.f('ix_users_subject'), table_name='users')
    op.drop_column('users', 'subject')
