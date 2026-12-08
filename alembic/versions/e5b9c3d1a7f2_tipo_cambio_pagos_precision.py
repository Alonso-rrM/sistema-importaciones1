"""tipo_cambio_pagos_precision

- registro_pagos.tipo_cambio y pagos_eliminados.tipo_cambio pasan de Numeric(15, 2) a Numeric(15, 4)
  para conservar los 3 decimales del tipo de cambio SUNAT (ej. 3.477) sin redondearlo a 2 decimales.
- Los registros existentes recuperan el tipo de cambio exacto desde tipo_cambio_aplicado.

Revision ID: e5b9c3d1a7f2
Revises: d3f81a6b2c45
Create Date: 2026-12-07
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e5b9c3d1a7f2'
down_revision: Union[str, Sequence[str], None] = 'd3f81a6b2c45'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        'registro_pagos',
        'tipo_cambio',
        existing_type=sa.Numeric(precision=15, scale=2),
        type_=sa.Numeric(precision=15, scale=4),
        existing_nullable=False,
    )
    op.alter_column(
        'pagos_eliminados',
        'tipo_cambio',
        existing_type=sa.Numeric(precision=15, scale=2),
        type_=sa.Numeric(precision=15, scale=4),
        existing_nullable=False,
    )
    op.execute(
        "UPDATE registro_pagos SET tipo_cambio = tipo_cambio_aplicado "
        "WHERE tipo_cambio_aplicado IS NOT NULL"
    )
    op.execute(
        "UPDATE pagos_eliminados SET tipo_cambio = tipo_cambio_aplicado "
        "WHERE tipo_cambio_aplicado IS NOT NULL"
    )


def downgrade() -> None:
    op.alter_column(
        'pagos_eliminados',
        'tipo_cambio',
        existing_type=sa.Numeric(precision=15, scale=4),
        type_=sa.Numeric(precision=15, scale=2),
        existing_nullable=False,
        postgresql_using='ROUND(tipo_cambio, 2)',
    )
    op.alter_column(
        'registro_pagos',
        'tipo_cambio',
        existing_type=sa.Numeric(precision=15, scale=4),
        type_=sa.Numeric(precision=15, scale=2),
        existing_nullable=False,
        postgresql_using='ROUND(tipo_cambio, 2)',
    )
