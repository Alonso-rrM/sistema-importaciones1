"""seguridad_de_sesiones

- usuarios: contador de intentos fallidos y bloqueo temporal.
- sesiones_revocadas: tokens de sesiones cerradas con «Salir» (el token deja de valer al instante).

Revision ID: d3f81a6b2c45
Revises: a8c2f5d7e913
Create Date: 2026-12-07
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd3f81a6b2c45'
down_revision: Union[str, Sequence[str], None] = 'a8c2f5d7e913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('usuarios', sa.Column('intentos_fallidos', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('usuarios', sa.Column('bloqueado_hasta', sa.DateTime(), nullable=True))
    op.create_table(
        'sesiones_revocadas',
        sa.Column('jti', sa.String(length=64), nullable=False),
        sa.Column('expira_en', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('jti'),
    )
    op.create_index('ix_sesiones_revocadas_expira_en', 'sesiones_revocadas', ['expira_en'])


def downgrade() -> None:
    op.drop_index('ix_sesiones_revocadas_expira_en', table_name='sesiones_revocadas')
    op.drop_table('sesiones_revocadas')
    op.drop_column('usuarios', 'bloqueado_hasta')
    op.drop_column('usuarios', 'intentos_fallidos')
