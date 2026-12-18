"""
Verifica el soporte de `forma_pago` en vouchers bancarios:
- Valor por defecto TRANSFERENCIA cuando no se envía.
- Creación, edición, filtrado y respaldo al eliminar para VENTANILLA_EFECTIVO y AGENTE_BANCARIO.
- Rechazo de valores inválidos (422).
"""
from datetime import date
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from sqlalchemy.schema import CreateTable

import main
import models
from constantes import FormaPagoVoucher, Moneda, Rol
from dependencies import get_current_user, get_db

TABLAS_VOUCHER = [
    models.CatBanco.__table__,
    models.CatImportador.__table__,
    models.VoucherBancario.__table__,
    models.VoucherEliminado.__table__,
    models.AuditLog.__table__,
]


def _crear_entorno():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with engine.begin() as conn:
        for tabla in TABLAS_VOUCHER:
            conn.execute(CreateTable(tabla))
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    with SessionLocal() as db:
        banco = models.CatBanco(nombre="SCOTIABANK")
        imp = models.CatImportador(nombre="T-IMPORTA PERU SAC", ruc="20612143651")
        db.add_all([banco, imp])
        db.commit()
        ids = {"banco_id": banco.id_banco, "id_importador": imp.id_importador}

    def override_get_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    def override_user():
        return SimpleNamespace(id_usuario=1, username="tesoreria", id_rol=Rol.FINANZAS, is_active=True)

    main.app.dependency_overrides[get_db] = override_get_db
    main.app.dependency_overrides[get_current_user] = override_user
    return TestClient(main.app), SessionLocal, ids


def test_forma_pago_voucher_ciclo_completo():
    client, SessionLocal, ids = _crear_entorno()
    hoy = date.today().isoformat()
    try:
        # 1. Por defecto es TRANSFERENCIA
        r1 = client.post("/vouchers/", json={
            "banco_id": ids["banco_id"],
            "id_importador": ids["id_importador"],
            "numero_operacion": "OP-100001",
            "monto_total": "500.00",
            "moneda": Moneda.USD,
            "fecha_transferencia": hoy,
        })
        assert r1.status_code == 200, r1.text
        v1 = r1.json()
        assert v1["forma_pago"] == FormaPagoVoucher.TRANSFERENCIA

        # 2. Ventanilla en efectivo con código de póliza/OMC sin guiones
        r2 = client.post("/vouchers/", json={
            "banco_id": ids["banco_id"],
            "id_importador": ids["id_importador"],
            "numero_operacion": "118202610596366802",
            "forma_pago": FormaPagoVoucher.VENTANILLA_EFECTIVO,
            "monto_total": "4412.00",
            "moneda": Moneda.USD,
            "fecha_transferencia": hoy,
        })
        assert r2.status_code == 200, r2.text
        v2 = r2.json()
        assert v2["forma_pago"] == FormaPagoVoucher.VENTANILLA_EFECTIVO

        # 3. Agente bancario
        r3 = client.post("/vouchers/", json={
            "banco_id": ids["banco_id"],
            "id_importador": ids["id_importador"],
            "numero_operacion": "AGTE-20261218-120145",
            "forma_pago": FormaPagoVoucher.AGENTE_BANCARIO,
            "monto_total": "300.00",
            "moneda": Moneda.PEN,
            "fecha_transferencia": hoy,
        })
        assert r3.status_code == 200, r3.text
        v3 = r3.json()
        assert v3["forma_pago"] == FormaPagoVoucher.AGENTE_BANCARIO

        # 4. Filtro por forma_pago en GET /vouchers/
        r_filtro = client.get(f"/vouchers/?forma_pago={FormaPagoVoucher.VENTANILLA_EFECTIVO}")
        assert r_filtro.status_code == 200
        lista = r_filtro.json()["data"]
        assert [v["id_voucher"] for v in lista] == [v2["id_voucher"]]

        # 5. Edición de forma_pago
        r_edit = client.put(f"/vouchers/{v3['id_voucher']}", json={
            "forma_pago": FormaPagoVoucher.VENTANILLA_EFECTIVO,
            "version": v3["version"],
        })
        assert r_edit.status_code == 200, r_edit.text
        assert r_edit.json()["forma_pago"] == FormaPagoVoucher.VENTANILLA_EFECTIVO

        # 6. Valor inválido rechazado con 422
        r_inv = client.post("/vouchers/", json={
            "banco_id": ids["banco_id"],
            "id_importador": ids["id_importador"],
            "numero_operacion": "OP-INVALIDA",
            "forma_pago": "CRIPTO",
            "monto_total": "100.00",
            "moneda": Moneda.USD,
            "fecha_transferencia": hoy,
        })
        assert r_inv.status_code == 422

        # 7. Eliminación conserva forma_pago en vouchers_eliminados
        r_del = client.request("DELETE", f"/vouchers/{v2['id_voucher']}", json={"motivo": "Prueba unitaria"})
        assert r_del.status_code == 200, r_del.text
        with SessionLocal() as db:
            respaldo = db.query(models.VoucherEliminado).filter_by(id_voucher=v2["id_voucher"]).first()
            assert respaldo is not None
            assert respaldo.forma_pago == FormaPagoVoucher.VENTANILLA_EFECTIVO
    finally:
        main.app.dependency_overrides.clear()
