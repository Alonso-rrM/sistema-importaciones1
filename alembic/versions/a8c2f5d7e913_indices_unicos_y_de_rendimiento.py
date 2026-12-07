"""indices_unicos_y_de_rendimiento

1) Candados contra duplicados EN LA BASE (índices únicos parciales, solo entre registros ACTIVOS):
   - vouchers_bancarios: mismo banco y mismo N° de operación (sin importar mayúsculas ni espacios).
   - registro_gastos: mismo proveedor, tipo de documento y N° de documento.
   Hasta ahora solo la aplicación lo revisaba con un SELECT previo; dos personas guardando a la vez podían
   duplicar un depósito (fondos ficticios) o una factura. Si ya existen duplicados, la migración se DETIENE
   (sin cambiar nada) y los lista para corregirlos primero.

2) Índices en las claves foráneas más consultadas (PostgreSQL no las indexa solo) y en la bitácora,
   para que las pantallas sigan rápidas cuando haya años de registros.

Revision ID: a8c2f5d7e913
Revises: c4a7d9e1f3b8
Create Date: 2026-12-07
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a8c2f5d7e913'
down_revision: Union[str, Sequence[str], None] = 'c4a7d9e1f3b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ACTIVO = 'ACTIVO'

INDICES_DE_RENDIMIENTO = [
    ('idx_voucher_importador', 'vouchers_bancarios', ['id_importador']),
    ('idx_voucher_banco', 'vouchers_bancarios', ['banco_id']),
    ('idx_dam_maestro', 'detalle_dams', ['id_maestro']),
    ('idx_maestro_importador', 'maestro_importaciones', ['id_importador']),
    ('idx_maestro_agente', 'maestro_importaciones', ['id_agente']),
    ('idx_maestro_proveedor', 'maestro_importaciones', ['id_proveedor']),
    ('idx_maestro_almacen', 'maestro_importaciones', ['id_almacen']),
    ('idx_gasto_tipo_doc', 'registro_gastos', ['id_tipo_doc']),
    ('idx_gasto_proveedor', 'registro_gastos', ['id_proveedor']),
    ('idx_gasto_concepto', 'registro_gastos', ['id_concepto']),
    ('idx_gasto_estado_pago', 'registro_gastos', ['estado_pago']),
    ('idx_pago_gasto', 'registro_pagos', ['id_gasto']),
    ('idx_pago_voucher', 'registro_pagos', ['voucher_id']),
    ('idx_pago_dam', 'registro_pagos', ['id_dam']),
    ('idx_pago_importador', 'registro_pagos', ['id_importador']),
    ('idx_audit_created', 'audit_logs', ['created_at']),
    ('idx_audit_usuario', 'audit_logs', ['id_usuario']),
    ('idx_audit_accion', 'audit_logs', ['accion']),
]


def _verificar_sin_duplicados() -> None:
    """Detiene la migración, sin cambiar nada, si ya hay registros que el índice único rechazaría."""
    conexion = op.get_bind()
    vouchers = conexion.execute(sa.text(
        "SELECT banco_id, upper(btrim(numero_operacion)) AS numero, count(*) AS veces "
        "FROM vouchers_bancarios WHERE estado_registro = :a GROUP BY 1, 2 HAVING count(*) > 1"
    ), {'a': ACTIVO}).fetchall()
    gastos = conexion.execute(sa.text(
        "SELECT id_proveedor, id_tipo_doc, numero_documento, count(*) AS veces "
        "FROM registro_gastos WHERE estado_registro = :a AND numero_documento IS NOT NULL AND numero_documento <> '' "
        "GROUP BY 1, 2, 3 HAVING count(*) > 1"
    ), {'a': ACTIVO}).fetchall()
    if vouchers or gastos:
        detalle = []
        detalle += [f"voucher repetido: banco {v[0]}, operación '{v[1]}' ({v[2]} veces)" for v in vouchers]
        detalle += [f"gasto repetido: proveedor {g[0]}, tipo {g[1]}, documento '{g[2]}' ({g[3]} veces)" for g in gastos]
        raise RuntimeError(
            "No se puede crear el candado anti-duplicados: ya hay registros repetidos. Elimine o corrija los "
            "duplicados (desde la pantalla, con su motivo) y vuelva a ejecutar 'alembic upgrade head'.\n  - "
            + "\n  - ".join(detalle)
        )


def upgrade() -> None:
    _verificar_sin_duplicados()

    op.create_index(
        'uq_voucher_banco_operacion_activo', 'vouchers_bancarios',
        ['banco_id', sa.text('upper(btrim(numero_operacion))')],
        unique=True, postgresql_where=sa.text(f"estado_registro = '{ACTIVO}'"),
    )
    op.create_index(
        'uq_gasto_documento_activo', 'registro_gastos',
        ['id_proveedor', 'id_tipo_doc', 'numero_documento'],
        unique=True,
        postgresql_where=sa.text(f"estado_registro = '{ACTIVO}' AND numero_documento IS NOT NULL AND numero_documento <> ''"),
    )
    for nombre, tabla, columnas in INDICES_DE_RENDIMIENTO:
        op.create_index(nombre, tabla, columnas, unique=False)


def downgrade() -> None:
    for nombre, tabla, _columnas in reversed(INDICES_DE_RENDIMIENTO):
        op.drop_index(nombre, table_name=tabla)
    op.drop_index('uq_gasto_documento_activo', table_name='registro_gastos')
    op.drop_index('uq_voucher_banco_operacion_activo', table_name='vouchers_bancarios')
