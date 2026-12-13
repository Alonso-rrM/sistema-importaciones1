"""Restricciones CHECK categóricas en maestro, DAM, gastos, pagos y vouchers.

Validadas previamente con scripts/verificar_valores.py (cat_proveedores.categoria se excluye
por conservar 1 registro histórico 'EXTRANJERO').

Revision ID: b3d5f7a9c204
Revises: a2c4e6f8b103
Create Date: 2026-12-13 01:40:00.000000
"""
from typing import Sequence, Union

from alembic import op

revision: str = "b3d5f7a9c204"
down_revision: Union[str, Sequence[str], None] = "a2c4e6f8b103"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_check_constraint(
        "ck_voucher_moneda", "vouchers_bancarios", "moneda IN ('USD', 'PEN')"
    )
    op.create_check_constraint(
        "ck_maestro_tipo_valor",
        "maestro_importaciones",
        "tipo_valor IS NULL OR tipo_valor IN ('DEFINITIVO', 'GARANTIZADO')",
    )
    op.create_check_constraint(
        "ck_maestro_status_llegada",
        "maestro_importaciones",
        "status_llegada IS NULL OR status_llegada IN ("
        "'EN TRÁNSITO', 'EN PUERTO', 'EN ALMACÉN TEMPORAL', "
        "'PENDIENTE DESCARGA', 'RETIRO PROGRAMADO', 'EN ALMACÉN')",
    )
    op.create_check_constraint(
        "ck_dam_canal_control",
        "detalle_dams",
        "canal_control IS NULL OR canal_control IN ('VERDE', 'NARANJA', 'ROJO')",
    )
    op.create_check_constraint(
        "ck_gasto_moneda", "registro_gastos", "moneda IN ('USD', 'PEN')"
    )
    op.create_check_constraint(
        "ck_gasto_estado_pago",
        "registro_gastos",
        "estado_pago IS NULL OR estado_pago IN ('PENDIENTE', 'PARCIAL', 'PAGADO')",
    )
    op.create_check_constraint(
        "ck_pago_moneda", "registro_pagos", "moneda IN ('USD', 'PEN')"
    )


def downgrade() -> None:
    op.drop_constraint("ck_pago_moneda", "registro_pagos", type_="check")
    op.drop_constraint("ck_gasto_estado_pago", "registro_gastos", type_="check")
    op.drop_constraint("ck_gasto_moneda", "registro_gastos", type_="check")
    op.drop_constraint("ck_dam_canal_control", "detalle_dams", type_="check")
    op.drop_constraint("ck_maestro_status_llegada", "maestro_importaciones", type_="check")
    op.drop_constraint("ck_maestro_tipo_valor", "maestro_importaciones", type_="check")
    op.drop_constraint("ck_voucher_moneda", "vouchers_bancarios", type_="check")
