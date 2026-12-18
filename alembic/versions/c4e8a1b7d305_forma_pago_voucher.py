"""Agregar forma_pago (medio de pago) en vouchers_bancarios y vouchers_eliminados.

Permite distinguir transferencias bancarias de pagos presenciales en ventanilla en efectivo
o en agente bancario (p. ej. pagos de póliza SUNAT / OMC en efectivo sin N° de operación).

Revision ID: c4e8a1b7d305
Revises: b3d5f7a9c204
Create Date: 2026-12-18 14:00:00.000000
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c4e8a1b7d305"
down_revision: Union[str, Sequence[str], None] = "b3d5f7a9c204"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "vouchers_bancarios",
        sa.Column("forma_pago", sa.String(length=30), nullable=False, server_default="TRANSFERENCIA"),
    )
    op.create_check_constraint(
        "ck_voucher_forma_pago",
        "vouchers_bancarios",
        "forma_pago IN ('TRANSFERENCIA', 'VENTANILLA_EFECTIVO', 'AGENTE_BANCARIO')",
    )
    op.add_column(
        "vouchers_eliminados",
        sa.Column("forma_pago", sa.String(length=30), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("vouchers_eliminados", "forma_pago")
    op.drop_constraint("ck_voucher_forma_pago", "vouchers_bancarios", type_="check")
    op.drop_column("vouchers_bancarios", "forma_pago")
