"""fecha_emision_y_documento_de_cobranza

Dos cambios que pidió la usuaria al probar con documentos reales:

1) El gasto deja de tener fecha de VENCIMIENTO (nadie la usaba ni la mide) y pasa a tener la fecha de EMISIÓN
   del documento (factura, documento de cobranza, C.D.A.). Se reemplaza la columna en registro_gastos y en la
   papelera gastos_eliminados. Si existieran fechas de vencimiento guardadas se pierden: la prueba previa
   (SELECT COUNT(*) ... WHERE fecha_vencimiento IS NOT NULL) debe dar 0. Quedan los respaldos.

2) catalogo_documentos_pago.exige_formato_comprobante: si es falso, el número del documento es libre.
   Sirve para el DOCUMENTO DE COBRANZA de la naviera (p. ej. LIMA261100260), que no tiene formato SERIE-NÚMERO.
   Todos los tipos que ya existen siguen exigiendo formato. Se crea el tipo "DOCUMENTO DE COBRANZA" si no existe.

Revision ID: c4a7d9e1f3b8
Revises: b6d4e8f2a1c7
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c4a7d9e1f3b8'
down_revision: Union[str, Sequence[str], None] = 'b6d4e8f2a1c7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # --- 1) fecha de emisión en lugar de fecha de vencimiento
    op.add_column('registro_gastos', sa.Column('fecha_emision', sa.Date(), nullable=True))
    op.add_column('gastos_eliminados', sa.Column('fecha_emision', sa.Date(), nullable=True))
    op.drop_index('idx_gasto_vencimiento_id', table_name='registro_gastos')
    op.drop_column('registro_gastos', 'fecha_vencimiento')
    op.drop_column('gastos_eliminados', 'fecha_vencimiento')
    op.create_index('idx_gasto_emision_id', 'registro_gastos', ['fecha_emision', 'id_gasto'], unique=False)

    # --- 2) tipos de comprobante con número libre
    op.add_column('catalogo_documentos_pago',
                  sa.Column('exige_formato_comprobante', sa.Boolean(), server_default=sa.true(), nullable=False))
    op.execute("""
        INSERT INTO catalogo_documentos_pago (nombre_documento, multiplicador_financiero, exige_formato_comprobante, estado_registro)
        SELECT 'DOCUMENTO DE COBRANZA', 1, false, 'ACTIVO'
        WHERE NOT EXISTS (SELECT 1 FROM catalogo_documentos_pago WHERE UPPER(nombre_documento) = 'DOCUMENTO DE COBRANZA')
    """)


def downgrade() -> None:
    op.drop_column('catalogo_documentos_pago', 'exige_formato_comprobante')
    op.drop_index('idx_gasto_emision_id', table_name='registro_gastos')
    op.add_column('gastos_eliminados', sa.Column('fecha_vencimiento', sa.Date(), nullable=True))
    op.add_column('registro_gastos', sa.Column('fecha_vencimiento', sa.Date(), nullable=True))
    op.create_index('idx_gasto_vencimiento_id', 'registro_gastos', ['fecha_vencimiento', 'id_gasto'], unique=False)
    op.drop_column('gastos_eliminados', 'fecha_emision')
    op.drop_column('registro_gastos', 'fecha_emision')
