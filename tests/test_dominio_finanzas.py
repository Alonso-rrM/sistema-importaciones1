"""Reglas de conversión y redondeo de pagos (domain/finanzas.py). No requiere base de datos."""
from decimal import Decimal

import pytest

from domain.finanzas import calcular_amortizacion_cruzada as amortizar

D = Decimal


@pytest.mark.parametrize("moneda", ["USD", "PEN"])
def test_misma_moneda_no_convierte(moneda):
    assert amortizar(D("150.00"), D("3.75"), moneda, moneda) == D("150.00")


def test_gasto_en_dolares_pagado_en_soles_divide_por_el_tipo_de_cambio():
    # S/ 375.00 a TC 3.75 amortizan USD 100.00
    assert amortizar(D("375.00"), D("3.75"), "USD", "PEN") == D("100.00")


def test_gasto_en_soles_pagado_en_dolares_multiplica_por_el_tipo_de_cambio():
    # USD 100.00 a TC 3.75 amortizan S/ 375.00
    assert amortizar(D("100.00"), D("3.75"), "PEN", "USD") == D("375.00")


@pytest.mark.parametrize(
    "importe, tc, moneda_gasto, moneda_pago, esperado",
    [
        ("100.00", "3.75", "USD", "PEN", "26.67"),   # 26.666… sube
        ("100.00", "3.00", "USD", "PEN", "33.33"),   # 33.333… baja
        ("1.00", "3.755", "PEN", "USD", "3.76"),     # 3.755 exacto: el medio centavo SUBE (no redondeo bancario)
        ("1.00", "3.745", "PEN", "USD", "3.75"),     # 3.745 exacto: también sube
        ("10.005", "1.00", "USD", "USD", "10.01"),   # misma moneda: también se cuantiza a 2 decimales
    ],
)
def test_redondeo_a_dos_decimales_medio_hacia_arriba(importe, tc, moneda_gasto, moneda_pago, esperado):
    assert amortizar(D(importe), D(tc), moneda_gasto, moneda_pago) == D(esperado)


@pytest.mark.parametrize("tc_invalido", ["0", "0.00", "-3.75"])
def test_tipo_de_cambio_cero_o_negativo_se_trata_como_uno(tc_invalido):
    # Protección contra división por cero: el importe pasa sin conversión
    assert amortizar(D("50.00"), D(tc_invalido), "USD", "PEN") == D("50.00")
    assert amortizar(D("50.00"), D(tc_invalido), "PEN", "USD") == D("50.00")


def test_el_resultado_siempre_tiene_dos_decimales():
    resultado = amortizar(D("100"), D("3.7"), "PEN", "USD")
    assert resultado == D("370.00")
    assert resultado.as_tuple().exponent == -2


# ---------- Regla única de amortización sobre pagos registrados ----------
from types import SimpleNamespace as Pago  # noqa: E402

from domain.finanzas import amortizacion_de_pago, tipo_cambio_efectivo, total_amortizado  # noqa: E402


@pytest.mark.parametrize("aplicado, registrado, esperado", [
    # Valores como los devuelve la base de datos (Decimal o vacío)
    (D("3.7525"), D("3.75"), "3.7525"),   # prevalece el TC aplicado (4 decimales)
    (None, D("3.75"), "3.75"),
    (None, None, "1.00"),
    (D("0"), D("3.75"), "3.75"),          # 0 se trata como "sin dato"
    (D("-1"), None, "1.00"),              # negativo: nunca se usa
])
def test_tipo_cambio_efectivo(aplicado, registrado, esperado):
    assert tipo_cambio_efectivo(aplicado, registrado) == D(esperado)


def test_cada_pago_se_redondea_por_separado():
    """Tres pagos de S/ 1.00 a TC 3.00 sobre un gasto en dólares amortizan 0.33 + 0.33 + 0.33 = 0.99 (no 1.00)."""
    pagos = [Pago(importe=D("1.00"), moneda="PEN", tipo_cambio_aplicado=D("3.0000"), tipo_cambio=D("3.00"))] * 3
    assert amortizacion_de_pago(pagos[0], "USD") == D("0.33")
    assert total_amortizado(pagos, "USD") == D("0.99")


def test_total_sin_pagos_es_cero():
    assert total_amortizado([], "USD") == D("0.00")


# ----------------------------------------------------------------- antigüedad de la deuda

import datetime as _dt  # noqa: E402

from constantes import TramoAntiguedad  # noqa: E402
from domain.finanzas import dias_de_antiguedad, tramo_de_antiguedad  # noqa: E402

HOY = _dt.date(2026, 11, 20)


def test_antiguedad_desde_la_emision():
    assert dias_de_antiguedad(_dt.date(2026, 11, 4), _dt.datetime(2026, 11, 18, 9, 0), HOY) == 16


def test_sin_emision_se_cuenta_desde_el_registro():
    assert dias_de_antiguedad(None, _dt.datetime(2026, 11, 10, 15, 30), HOY) == 10
    assert dias_de_antiguedad(None, _dt.date(2026, 11, 10), HOY) == 10


def test_una_emision_futura_o_sin_fechas_cuenta_cero():
    assert dias_de_antiguedad(_dt.date(2026, 12, 1), None, HOY) == 0
    assert dias_de_antiguedad(None, None, HOY) == 0


def test_tramos_de_antiguedad():
    import pytest as _pytest
    for dias, tramo in [(0, TramoAntiguedad.HASTA_7_DIAS), (7, TramoAntiguedad.HASTA_7_DIAS),
                        (8, TramoAntiguedad.DE_8_A_30_DIAS), (30, TramoAntiguedad.DE_8_A_30_DIAS),
                        (31, TramoAntiguedad.MAS_DE_30_DIAS), (400, TramoAntiguedad.MAS_DE_30_DIAS)]:
        assert tramo_de_antiguedad(dias) == tramo, dias
    assert _pytest is not None


def test_saldo_de_gasto_convierte_cada_pago_a_la_moneda_del_gasto():
    from types import SimpleNamespace
    from domain.finanzas import saldo_de_gasto, total_amortizado
    pago_pen = SimpleNamespace(importe=Decimal("375.00"), moneda="PEN", tipo_cambio=Decimal("3.75"), tipo_cambio_aplicado=Decimal("3.75"))
    assert total_amortizado([pago_pen], "USD") == Decimal("100.00")
    assert saldo_de_gasto("100", [pago_pen], "USD") == Decimal("0.00")
    assert saldo_de_gasto("250.00", [pago_pen], "USD") == Decimal("150.00")
    assert saldo_de_gasto("80", [pago_pen], "USD") == Decimal("0.00")        # nunca negativo
    assert saldo_de_gasto("80", [], "USD") == Decimal("80.00")
    assert saldo_de_gasto(None, [], "USD") == Decimal("0.00")


def test_caso_real_tributos_usd_pagado_en_soles_con_tc_sunat_3_decimales():
    """USD 12,566.00 convertido por Tesorería al TC SUNAT 3.477 = S/ 43,691.98 cierra el gasto a USD 0.00."""
    from domain.finanzas import saldo_de_gasto
    from services.pagos import _texto_tc, convertir_moneda

    assert convertir_moneda(D("12566.00"), "USD", "PEN", D("3.477")) == D("43691.98")
    assert amortizar(D("43691.98"), D("3.477"), "USD", "PEN") == D("12566.00")

    pago_exacto = Pago(importe=D("43691.98"), moneda="PEN", tipo_cambio=D("3.4770"), tipo_cambio_aplicado=D("3.4770"))
    assert saldo_de_gasto("12566.00", [pago_exacto], "USD") == D("0.00")

    # Si se digita un TC distinto (3.478) con el mismo voucher de S/ 43,691.98, quedan USD 3.61 pendientes
    pago_otro_tc = Pago(importe=D("43691.98"), moneda="PEN", tipo_cambio=D("3.4780"), tipo_cambio_aplicado=D("3.4780"))
    assert amortizar(D("43691.98"), D("3.478"), "USD", "PEN") == D("12562.39")
    assert saldo_de_gasto("12566.00", [pago_otro_tc], "USD") == D("3.61")

    assert _texto_tc(D("3.4770")) == "3.477"
    assert _texto_tc(D("3.7500")) == "3.750"
    assert _texto_tc(D("3.7543")) == "3.7543"
