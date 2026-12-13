"""invariantes_financieras_y_pg_trgm

Revision ID: f6a1c8e3b904
Revises: e5b9c3d1a7f2
Create Date: 2026-12-12 23:40:00.000000

Agrega invariantes financieras CHECK en PostgreSQL (saldos y montos válidos) e índices GIN
de trigramas (pg_trgm) para que las búsquedas ILIKE '%...%' escalen en milisegundos.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "f6a1c8e3b904"
down_revision: Union[str, Sequence[str], None] = "e5b9c3d1a7f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_CHECKS = (
    ("vouchers_bancarios", "ck_voucher_monto_total_positivo", "monto_total > 0"),
    ("vouchers_bancarios", "ck_voucher_saldo_no_negativo", "saldo_disponible >= 0"),
    ("vouchers_bancarios", "ck_voucher_saldo_no_supera_total", "saldo_disponible <= monto_total"),
    ("registro_gastos", "ck_gasto_monto_original_positivo", "monto_original > 0"),
    ("registro_pagos", "ck_pago_importe_positivo", "importe > 0"),
    ("registro_pagos", "ck_pago_monto_origen_positivo", "monto_moneda_origen > 0"),
    ("registro_pagos", "ck_pago_tc_positivo", "tipo_cambio > 0"),
)

_INDICES_TRGM = (
    ("idx_voucher_num_op_trgm", "vouchers_bancarios", "numero_operacion"),
    ("idx_maestro_factura_trgm", "maestro_importaciones", "numero_factura"),
    ("idx_maestro_cont_trgm", "maestro_importaciones", "n_cont_fisico"),
    ("idx_dam_numero_trgm", "detalle_dams", "numero_de_dam"),
    ("idx_gasto_num_doc_trgm", "registro_gastos", "numero_documento"),
)


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")

    for tabla, nombre, condicion in _CHECKS:
        op.create_check_constraint(nombre, tabla, condicion)

    for nombre, tabla, columna in _INDICES_TRGM:
        op.create_index(
            nombre,
            tabla,
            [columna],
            unique=False,
            postgresql_using="gin",
            postgresql_ops={columna: "gin_trgm_ops"},
        )


def downgrade() -> None:
    for nombre, tabla, _ in reversed(_INDICES_TRGM):
        op.drop_index(nombre, table_name=tabla)

    for tabla, nombre, _ in reversed(_CHECKS):
        op.drop_constraint(nombre, tabla, type_="check")
