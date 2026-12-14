"""
Verifica los filtros exactos `id_gasto`, `id_dam` e `id_maestro` en GET /gastos/.
Asegura que las pantallas (Pagos ?gasto_id=, DAMs y Logística) obtengan únicamente los registros
exactos sin depender de búsquedas por subcadena ni topes de página.
"""
from decimal import Decimal
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from sqlalchemy.schema import CreateTable

import main
import models
from constantes import CategoriaProveedor, EstadoPago, Moneda, Rol, TipoGasto
from dependencies import get_current_user, get_db

TABLAS_GASTOS = [
    models.CatImportador.__table__,
    models.CatAgente.__table__,
    models.CatAlmacen.__table__,
    models.CatProveedor.__table__,
    models.CatConceptoPago.__table__,
    models.CatalogoDocumentoPago.__table__,
    models.CatBanco.__table__,
    models.MaestroImportacion.__table__,
    models.DetalleDam.__table__,
    models.RegistroGasto.__table__,
    models.VoucherBancario.__table__,
    models.RegistroPago.__table__,
    models.AuditLog.__table__,
]


def _crear_entorno():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with engine.begin() as conn:
        for tabla in TABLAS_GASTOS:
            conn.execute(CreateTable(tabla))
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    with SessionLocal() as db:
        imp = models.CatImportador(nombre="IMP FILTROS S.A.C.", ruc="20100047218")
        imp2 = models.CatImportador(nombre="IMP DOS S.A.C.", ruc="20100047226")
        prov = models.CatProveedor(nombre="NAVIERA UNO S.A.C.", ruc="20100070970", categoria=CategoriaProveedor.NACIONAL)
        conc = models.CatConceptoPago(nombre="FLETE MARÍTIMO", tipo_gasto=TipoGasto.FIJO_DESPACHO)
        doc = models.CatalogoDocumentoPago(nombre_documento="FACTURA", multiplicador_financiero=1)
        db.add_all([imp, imp2, prov, conc, doc])
        db.flush()

        # Facturas cuyos textos son prefijo una de otra (FA-10 vs FA-100) para probar que el filtro por ID no colisiona.
        m1 = models.MaestroImportacion(numero_factura="FA-10", n_cont_fisico="MSCU7770001", id_importador=imp.id_importador)
        m2 = models.MaestroImportacion(numero_factura="FA-100", n_cont_fisico="CMAU8880002", id_importador=imp2.id_importador)
        db.add_all([m1, m2])
        db.flush()

        d1 = models.DetalleDam(id_maestro=m1.id_maestro, numero_de_dam="118-2026-10-000010")
        d2 = models.DetalleDam(id_maestro=m1.id_maestro, numero_de_dam="118-2026-10-000011")
        d3 = models.DetalleDam(id_maestro=m2.id_maestro, numero_de_dam="118-2026-10-000100")
        db.add_all([d1, d2, d3])
        db.flush()

        g1 = models.RegistroGasto(
            id_dam=d1.id_dam, id_concepto=conc.id_concepto, id_proveedor=prov.id_proveedor,
            id_tipo_doc=doc.id_tipo_doc, numero_documento="F001-00000001",
            monto_original=Decimal("500.00"), moneda=Moneda.USD, estado_pago=EstadoPago.PENDIENTE,
        )
        g2 = models.RegistroGasto(
            id_dam=d2.id_dam, id_concepto=conc.id_concepto, id_proveedor=prov.id_proveedor,
            id_tipo_doc=doc.id_tipo_doc, numero_documento="F001-00000002",
            monto_original=Decimal("300.00"), moneda=Moneda.USD, estado_pago=EstadoPago.PAGADO,
        )
        g3 = models.RegistroGasto(
            id_dam=d3.id_dam, id_concepto=conc.id_concepto, id_proveedor=prov.id_proveedor,
            id_tipo_doc=doc.id_tipo_doc, numero_documento="F001-00000003",
            monto_original=Decimal("900.00"), moneda=Moneda.PEN, estado_pago=EstadoPago.PENDIENTE,
        )
        db.add_all([g1, g2, g3])
        db.commit()

        ids = {
            "imp1": imp.id_importador, "imp2": imp2.id_importador,
            "m1": m1.id_maestro, "m2": m2.id_maestro,
            "d1": d1.id_dam, "d2": d2.id_dam, "d3": d3.id_dam,
            "g1": g1.id_gasto, "g2": g2.id_gasto, "g3": g3.id_gasto,
        }

    return SessionLocal, ids


def test_filtros_exactos_por_id_gasto_dam_y_maestro():
    SessionLocal, ids = _crear_entorno()

    def override_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    main.app.dependency_overrides[get_db] = override_db
    main.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id_usuario=1, id_rol=Rol.SUPERADMIN, is_active=True
    )
    try:
        cliente = TestClient(main.app)

        # 1. Filtro exacto por id_gasto (incluso si el gasto está PAGADO)
        r_gasto = cliente.get("/gastos/", params={"id_gasto": ids["g2"]})
        assert r_gasto.status_code == 200, r_gasto.text
        datos_g = r_gasto.json()["data"]
        assert [g["id_gasto"] for g in datos_g] == [ids["g2"]]
        assert datos_g[0]["estado_pago"] == EstadoPago.PAGADO

        # 2. Filtro exacto por id_dam (no devuelve gastos de otras DAMs del mismo expediente)
        r_dam = cliente.get("/gastos/", params={"id_dam": ids["d1"]})
        assert r_dam.status_code == 200, r_dam.text
        assert [g["id_gasto"] for g in r_dam.json()["data"]] == [ids["g1"]]

        # 3. Filtro exacto por id_maestro (agrupa todas las DAMs de m1 sin mezclar con m2 FA-100)
        r_maestro = cliente.get("/gastos/", params={"id_maestro": ids["m1"]})
        assert r_maestro.status_code == 200, r_maestro.text
        assert {g["id_gasto"] for g in r_maestro.json()["data"]} == {ids["g1"], ids["g2"]}
        assert r_maestro.json()["total_registros"] == 2

        # 4. Filtro exacto por id_importador (clave para armar pagos por lote multi-contenedor)
        r_imp = cliente.get("/gastos/", params={"id_importador": ids["imp2"]})
        assert r_imp.status_code == 200, r_imp.text
        assert [g["id_gasto"] for g in r_imp.json()["data"]] == [ids["g3"]]

        # 5. Búsqueda libre por número de contenedor físico (n_cont_fisico)
        r_cont = cliente.get("/gastos/", params={"search": "CMAU8880002"})
        assert r_cont.status_code == 200, r_cont.text
        assert [g["id_gasto"] for g in r_cont.json()["data"]] == [ids["g3"]]
    finally:
        main.app.dependency_overrides.clear()
