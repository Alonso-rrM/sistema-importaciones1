"""Tabla de adjuntos (PDF e imágenes de comprobantes para gastos y vouchers).

Revision ID: a2c4e6f8b103
Revises: f6a1c8e3b904
Create Date: 2026-12-13 01:35:00.000000
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a2c4e6f8b103"
down_revision: Union[str, Sequence[str], None] = "f6a1c8e3b904"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "adjuntos",
        sa.Column("id_adjunto", sa.Integer(), nullable=False),
        sa.Column("entidad_tipo", sa.String(length=20), nullable=False),
        sa.Column("entidad_id", sa.Integer(), nullable=False),
        sa.Column("nombre_original", sa.String(length=255), nullable=False),
        sa.Column("nombre_guardado", sa.String(length=120), nullable=False),
        sa.Column("tipo_mime", sa.String(length=100), nullable=False),
        sa.Column("tamano_bytes", sa.Integer(), nullable=False),
        sa.Column("subido_por", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("tamano_bytes > 0", name="ck_adjunto_tamano_positivo"),
        sa.CheckConstraint("entidad_tipo IN ('GASTO', 'VOUCHER')", name="ck_adjunto_entidad_tipo"),
        sa.ForeignKeyConstraint(["subido_por"], ["usuarios.id_usuario"]),
        sa.PrimaryKeyConstraint("id_adjunto"),
        sa.UniqueConstraint("nombre_guardado"),
    )
    op.create_index("ix_adjuntos_id_adjunto", "adjuntos", ["id_adjunto"], unique=False)
    op.create_index("idx_adjunto_entidad", "adjuntos", ["entidad_tipo", "entidad_id"], unique=False)


def downgrade() -> None:
    op.drop_index("idx_adjunto_entidad", table_name="adjuntos")
    op.drop_index("ix_adjuntos_id_adjunto", table_name="adjuntos")
    op.drop_table("adjuntos")
