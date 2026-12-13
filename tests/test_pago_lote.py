"""
Pruebas de pago por lote (POST /pagos/lote): atomicidad, validación de importador único,
duplicados, saldo insuficiente, moneda cruzada e idempotencia.
"""
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from sqlalchemy.schema import CreateTable

import main
import models
from constantes import EstadoPago, EstadoRegistro, Moneda, Rol
from dependencies import get_current_user, get_db

TABLAS_LOTE = [
    models.CatRol.__table__,
    models.Usuario.__table__,
    models.CatImportador.__table__,
    models.CatBanco.__table__,
    models.CatConceptoPago.__table__,
    models.MaestroImportacion.__table__,
    models.DetalleDam.__table__,
    models.VoucherBancario.__table__,
    models.RegistroGasto.__table__,
    models.RegistroPago.__table__,
    models.HistorialTipoCambio.__table__,
    models.RegistroIdempotencia.__table__,
    models.AuditLog.__table__,
]


@pytest.fixture
def entorno_lote():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    # Se crean las tablas sin índices funcionales específicos de PostgreSQL (p. ej. btrim / pg_trgm)
    with engine.begin() as conn:
        for tabla in TABLAS_LOTE:
            conn.execute(CreateTable(tabla))
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    db = SessionLocal()
    try:
        imp1 = models.CatImportador(nombre="IMP UNO S.A.C.", ruc="20100047218")
        imp2 = models.CatImportador(nombre="IMP DOS S.A.C.", ruc="20100070970")
        banco = models.CatBanco(nombre="BCP")
        concepto = models.CatConceptoPago(nombre="FLETE LOCAL")
        db.add_all([imp1, imp2, banco, concepto])
        db.flush()

        m1 = models.MaestroImportacion(numero_factura="CONT-001", id_importador=imp1.id_importador)
        m2 = models.MaestroImportacion(numero_factura="CONT-002", id_importador=imp2.id_importador)
        db.add_all([m1, m2])
        db.flush()

        d1 = models.DetalleDam(id_maestro=m1.id_maestro, numero_de_dam="118-2026-10-000001")
        d2 = models.DetalleDam(id_maestro=m2.id_maestro, numero_de_dam="118-2026-10-000002")
        db.add_all([d1, d2])
        db.flush()

        g1 = models.RegistroGasto(
            id_dam=d1.id_dam, id_concepto=concepto.id_concepto,
            monto_original=Decimal("100.00"), moneda=Moneda.USD, estado_pago=EstadoPago.PENDIENTE,
        )
        g2 = models.RegistroGasto(
            id_dam=d1.id_dam, id_concepto=concepto.id_concepto,
            monto_original=Decimal("150.00"), moneda=Moneda.USD, estado_pago=EstadoPago.PENDIENTE,
        )
        g3_pen = models.RegistroGasto(
            id_dam=d1.id_dam, id_concepto=concepto.id_concepto,
            monto_original=Decimal("350.00"), moneda=Moneda.PEN, estado_pago=EstadoPago.PENDIENTE,
        )
        g_otro_imp = models.RegistroGasto(
            id_dam=d2.id_dam, id_concepto=concepto.id_concepto,
            monto_original=Decimal("50.00"), moneda=Moneda.USD, estado_pago=EstadoPago.PENDIENTE,
        )
        voucher = models.VoucherBancario(
            banco_id=banco.id_banco, id_importador=imp1.id_importador,
            numero_operacion="OP-LOTE-001", monto_total=Decimal("500.00"),
            saldo_disponible=Decimal("500.00"), moneda=Moneda.USD,
            fecha_transferencia=date.today(),
        )
        tc_hoy = models.HistorialTipoCambio(
            fecha=date.today(), precio_compra=Decimal("3.495"), precio_venta=Decimal("3.500"),
        )
        db.add_all([g1, g2, g3_pen, g_otro_imp, voucher, tc_hoy])
        db.commit()

        ids = {
            "g1": g1.id_gasto,
            "g2": g2.id_gasto,
            "g3_pen": g3_pen.id_gasto,
            "g_otro_imp": g_otro_imp.id_gasto,
            "voucher": voucher.id_voucher,
        }
    finally:
        db.close()

    def override_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    main.app.dependency_overrides[get_db] = override_db
    main.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id_usuario=1, id_rol=Rol.FINANZAS, username="tesorera", is_active=True
    )

    yield TestClient(main.app), SessionLocal, ids
    main.app.dependency_overrides.clear()


def test_lote_mismo_importador_y_multimoneda_liquida_todo(entorno_lote):
    client, SessionLocal, ids = entorno_lote
    payload = {
        "voucher_id": ids["voucher"],
        "fecha_pago": date.today().isoformat(),
        "items": [
            {"id_gasto": ids["g1"], "moneda": Moneda.USD, "importe": "100.00", "tipo_cambio": "1.000"},
            {"id_gasto": ids["g2"], "moneda": Moneda.USD, "importe": "150.00", "tipo_cambio": "1.000"},
            {"id_gasto": ids["g3_pen"], "moneda": Moneda.PEN, "importe": "350.00", "tipo_cambio": "3.500"},
        ],
    }
    r = client.post("/pagos/lote", json=payload, headers={"Idempotency-Key": "lote-ok-1"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["pagos"]) == 3
    # 100 + 150 + (350 / 3.500 = 100) = 350.00 USD debitados del voucher de 500.00
    assert Decimal(body["total_debitado_voucher"]) == Decimal("350.00")
    assert Decimal(body["saldo_voucher_restante"]) == Decimal("150.00")
    assert body["moneda_voucher"] == Moneda.USD

    # Idempotencia: reenviar con la misma clave devuelve la misma respuesta sin volver a descontar
    r2 = client.post("/pagos/lote", json=payload, headers={"Idempotency-Key": "lote-ok-1"})
    assert r2.status_code == 200
    assert r2.json() == body

    with SessionLocal() as db:
        v = db.query(models.VoucherBancario).filter_by(id_voucher=ids["voucher"]).first()
        assert v.saldo_disponible == Decimal("150.00")
        for gid in (ids["g1"], ids["g2"], ids["g3_pen"]):
            g = db.query(models.RegistroGasto).filter_by(id_gasto=gid).first()
            assert g.estado_pago == EstadoPago.PAGADO
        assert db.query(models.RegistroPago).filter_by(estado_registro=EstadoRegistro.ACTIVO).count() == 3


def test_lote_saldo_insuficiente_revierte_todo_sin_pagos_parciales(entorno_lote):
    client, SessionLocal, ids = entorno_lote
    with SessionLocal() as db:
        v = db.query(models.VoucherBancario).filter_by(id_voucher=ids["voucher"]).first()
        v.saldo_disponible = Decimal("120.00")
        db.commit()

    payload = {
        "voucher_id": ids["voucher"],
        "fecha_pago": date.today().isoformat(),
        "items": [
            {"id_gasto": ids["g1"], "moneda": Moneda.USD, "importe": "100.00", "tipo_cambio": "1.000"},
            {"id_gasto": ids["g2"], "moneda": Moneda.USD, "importe": "50.00", "tipo_cambio": "1.000"},
        ],
    }
    r = client.post("/pagos/lote", json=payload)
    assert r.status_code == 400
    assert "Saldo insuficiente" in r.json()["detail"]

    with SessionLocal() as db:
        v = db.query(models.VoucherBancario).filter_by(id_voucher=ids["voucher"]).first()
        assert v.saldo_disponible == Decimal("120.00")
        assert db.query(models.RegistroPago).count() == 0
        assert db.query(models.RegistroGasto).filter_by(id_gasto=ids["g1"]).first().estado_pago == EstadoPago.PENDIENTE


def test_lote_rechaza_importadores_mezclados(entorno_lote):
    client, _SessionLocal, ids = entorno_lote
    payload = {
        "voucher_id": ids["voucher"],
        "items": [
            {"id_gasto": ids["g1"], "moneda": Moneda.USD, "importe": "50.00", "tipo_cambio": "1.000"},
            {"id_gasto": ids["g_otro_imp"], "moneda": Moneda.USD, "importe": "50.00", "tipo_cambio": "1.000"},
        ],
    }
    r = client.post("/pagos/lote", json=payload)
    assert r.status_code == 400
    assert "mismo importador" in r.json()["detail"]


def test_lote_rechaza_gastos_repetidos(entorno_lote):
    client, _SessionLocal, ids = entorno_lote
    payload = {
        "voucher_id": ids["voucher"],
        "items": [
            {"id_gasto": ids["g1"], "moneda": Moneda.USD, "importe": "20.00", "tipo_cambio": "1.000"},
            {"id_gasto": ids["g1"], "moneda": Moneda.USD, "importe": "30.00", "tipo_cambio": "1.000"},
        ],
    }
    r = client.post("/pagos/lote", json=payload)
    assert r.status_code == 400
    assert "repetidos" in r.json()["detail"]
