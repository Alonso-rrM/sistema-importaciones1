"""
Pruebas de los endpoints gerenciales de Reportes:
  - GET /reportes/ranking-proveedores (y exportación .xlsx)
  - GET /reportes/gastos-operativos (sin FOB ni Flete, más CFR aparte, y exportación .xlsx)
  - GET /reportes/alertas-operativas (riesgo de demurrage + deudas vencidas > 30 días)
"""
from datetime import date, timedelta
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
from constantes import CategoriaProveedor, EstadoPago, Moneda, Rol, StatusLlegada, TipoGasto
from dependencies import get_current_user, get_db

TABLAS_REPORTES = [
    models.CatImportador.__table__,
    models.CatProveedor.__table__,
    models.CatAlmacen.__table__,
    models.CatBanco.__table__,
    models.CatConceptoPago.__table__,
    models.MaestroImportacion.__table__,
    models.DetalleDam.__table__,
    models.VoucherBancario.__table__,
    models.RegistroGasto.__table__,
    models.RegistroPago.__table__,
    models.AuditLog.__table__,
]


@pytest.fixture
def entorno_reportes():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with engine.begin() as conn:
        for tabla in TABLAS_REPORTES:
            conn.execute(CreateTable(tabla))
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    hoy = date.today()
    with SessionLocal() as db:
        imp = models.CatImportador(nombre="IMPORTADORA CENTRAL S.A.C.", ruc="20100047218")
        alm = models.CatAlmacen(nombre="NEPTUNIA")
        p_naviera = models.CatProveedor(nombre="NAVIERA PACIFICO S.A.C.", ruc="20100070970", categoria=CategoriaProveedor.NACIONAL)
        p_almacen = models.CatProveedor(nombre="ALMACEN CALLAO S.A.", ruc="20100128218", categoria=CategoriaProveedor.NACIONAL)
        c_fijo = models.CatConceptoPago(nombre="VISTO BUENO", tipo_gasto=TipoGasto.FIJO_DESPACHO)
        c_post = models.CatConceptoPago(nombre="TRANSPORTE LOCAL", tipo_gasto=TipoGasto.POST_LEVANTE)
        c_extra = models.CatConceptoPago(nombre="DEMURRAGE CONTENEDOR", tipo_gasto=TipoGasto.EXTRAORDINARIO)
        db.add_all([imp, alm, p_naviera, p_almacen, c_fijo, c_post, c_extra])
        db.flush()

        # Contenedor 1: En Puerto hace 18 días (CRÍTICA demurrage), FOB 10000 + Flete 2000 = CFR 12000
        m_critico = models.MaestroImportacion(
            numero_factura="FAC-CRIT-01",
            n_cont_fisico="MSCU1111111",
            id_importador=imp.id_importador,
            id_almacen=alm.id_almacen,
            fecha_arribo=hoy - timedelta(days=18),
            status_llegada=StatusLlegada.EN_PUERTO,
            fob_usd=Decimal("10000.00"),
            flete_usd=Decimal("2000.00"),
            cfr_usd=Decimal("12000.00"),
        )
        # Contenedor 2: En Almacén Temporal hace 9 días (ADVERTENCIA demurrage)
        m_adv = models.MaestroImportacion(
            numero_factura="FAC-ADV-02",
            n_cont_fisico="MSCU2222222",
            id_importador=imp.id_importador,
            id_almacen=alm.id_almacen,
            fecha_arribo=hoy - timedelta(days=9),
            status_llegada=StatusLlegada.EN_ALMACEN_TEMPORAL,
            fob_usd=Decimal("5000.00"),
            flete_usd=Decimal("1000.00"),
            cfr_usd=Decimal("6000.00"),
        )
        # Contenedor 3: Ya EN ALMACÉN (NO debe disparar alerta de demurrage aunque arribó hace 30 días)
        m_ok = models.MaestroImportacion(
            numero_factura="FAC-OK-03",
            n_cont_fisico="MSCU3333333",
            id_importador=imp.id_importador,
            fecha_arribo=hoy - timedelta(days=30),
            status_llegada=StatusLlegada.EN_ALMACEN,
            fob_usd=Decimal("4000.00"),
            flete_usd=Decimal("500.00"),
            cfr_usd=Decimal("4500.00"),
        )
        db.add_all([m_critico, m_adv, m_ok])
        db.flush()

        d1 = models.DetalleDam(id_maestro=m_critico.id_maestro, numero_de_dam="118-2026-10-000101")
        d2 = models.DetalleDam(id_maestro=m_adv.id_maestro, numero_de_dam="118-2026-10-000102")
        db.add_all([d1, d2])
        db.flush()

        # Gastos del Contenedor 1 (TC ref = 4.000):
        #  - Fijo: USD 600 (PAGADO, emitido hace 40 días -> NO debe salir en deudas vencidas)
        #  - Post-Levante: PEN 1200 (= USD 300 a TC 4.0, PENDIENTE, emitido hace 45 días -> SÍ sale en deudas vencidas)
        #  - Extraordinario: USD 300 (PARCIAL con pago 100 -> saldo USD 200, emitido hace 10 días -> NO vencida)
        # Total Operativos Contenedor 1 (sin FOB ni Flete) = 600 + 300 + 300 = 1200 USD (10% del CFR 12000!)
        g1_fijo = models.RegistroGasto(
            id_dam=d1.id_dam, id_concepto=c_fijo.id_concepto, id_proveedor=p_naviera.id_proveedor,
            monto_original=Decimal("600.00"), moneda=Moneda.USD, estado_pago=EstadoPago.PAGADO,
            fecha_emision=hoy - timedelta(days=40), numero_documento="F001-00000001",
        )
        g1_post = models.RegistroGasto(
            id_dam=d1.id_dam, id_concepto=c_post.id_concepto, id_proveedor=p_almacen.id_proveedor,
            monto_original=Decimal("1200.00"), moneda=Moneda.PEN, estado_pago=EstadoPago.PENDIENTE,
            fecha_emision=hoy - timedelta(days=45), numero_documento="F001-00000002",
        )
        g1_extra = models.RegistroGasto(
            id_dam=d1.id_dam, id_concepto=c_extra.id_concepto, id_proveedor=p_naviera.id_proveedor,
            monto_original=Decimal("300.00"), moneda=Moneda.USD, estado_pago=EstadoPago.PARCIAL,
            fecha_emision=hoy - timedelta(days=10), numero_documento="F001-00000003",
        )
        db.add_all([g1_fijo, g1_post, g1_extra])
        db.flush()

        # Pagos reales
        db.add_all([
            models.RegistroPago(
                id_dam=d1.id_dam, id_gasto=g1_fijo.id_gasto, id_concepto=c_fijo.id_concepto,
                id_importador=imp.id_importador, moneda=Moneda.USD, importe=Decimal("600.00"),
                tipo_cambio=Decimal("1.0000"), tipo_cambio_aplicado=Decimal("1.0000"),
                monto_moneda_origen=Decimal("600.00"), fecha_pago=hoy,
            ),
            models.RegistroPago(
                id_dam=d1.id_dam, id_gasto=g1_extra.id_gasto, id_concepto=c_extra.id_concepto,
                id_importador=imp.id_importador, moneda=Moneda.USD, importe=Decimal("100.00"),
                tipo_cambio=Decimal("1.0000"), tipo_cambio_aplicado=Decimal("1.0000"),
                monto_moneda_origen=Decimal("100.00"), fecha_pago=hoy,
            ),
        ])
        db.commit()

    def override_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    main.app.dependency_overrides[get_db] = override_db
    main.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id_usuario=1, id_rol=Rol.SUPERADMIN, username="admin", is_active=True
    )
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def test_gastos_operativos_excluye_fob_y_flete_y_calcula_ratio_cfr(entorno_reportes):
    r = entorno_reportes.get("/reportes/gastos-operativos?tipo_cambio_referencial=4.000")
    assert r.status_code == 200, r.text
    body = r.json()

    cont_map = {c["numero_factura"]: c for c in body["contenedores"]}
    c1 = cont_map["FAC-CRIT-01"]

    # Gastos Operativos = 600 (Fijo) + 300 (Post: 1200 PEN / 4) + 300 (Extra) = 1200.00 USD (SIN FOB 10000 ni Flete 2000)
    assert c1["fijos_despacho_usd"] == 600.0
    assert c1["post_levante_usd"] == 300.0
    assert c1["extraordinarios_usd"] == 300.0
    assert c1["total_gastos_operativos_usd"] == 1200.0
    assert c1["operativos_nativo_usd"] == 900.0
    assert c1["operativos_nativo_pen"] == 1200.0
    # Pendiente: 1200 PEN (=300 USD) + 200 USD = 500 USD
    assert c1["pendiente_operativo_usd"] == 500.0
    # CFR aparte = 12000 -> % Operativo / CFR = 10.0%, % Extraordinarios = 25.0%, Costo Puesto = 13200
    assert c1["cfr_usd"] == 12000.0
    assert c1["porcentaje_operativo_sobre_cfr"] == 10.0
    assert c1["porcentaje_extraordinarios"] == 25.0
    assert c1["costo_puesto_total_usd"] == 13200.0

    # Exportación Excel responde archivo xlsx válido
    r_xlsx = entorno_reportes.get("/reportes/gastos-operativos/exportar?tipo_cambio_referencial=4.000")
    assert r_xlsx.status_code == 200
    assert r_xlsx.content.startswith(b"PK")


def test_ranking_proveedores_agrupa_y_ordena_por_exposicion(entorno_reportes):
    r = entorno_reportes.get("/reportes/ranking-proveedores?tipo_cambio_referencial=4.000")
    assert r.status_code == 200, r.text
    body = r.json()
    provs = body["proveedores"]
    assert len(provs) == 2

    # 1° NAVIERA PACIFICO: 600 + 300 = 900 USD (pagado 700, pendiente 200)
    assert provs[0]["nombre"] == "NAVIERA PACIFICO S.A.C."
    assert provs[0]["total_equiv_usd"] == 900.0
    assert provs[0]["pagado_equiv_usd"] == 700.0
    assert provs[0]["pendiente_equiv_usd"] == 200.0
    assert provs[0]["cantidad_gastos"] == 2

    # 2° ALMACEN CALLAO: PEN 1200 = 300 USD (pendiente 300)
    assert provs[1]["nombre"] == "ALMACEN CALLAO S.A."
    assert provs[1]["total_pen"] == 1200.0
    assert provs[1]["total_equiv_usd"] == 300.0
    assert provs[1]["pendiente_equiv_usd"] == 300.0

    r_xlsx = entorno_reportes.get("/reportes/ranking-proveedores/exportar?tipo_cambio_referencial=4.000")
    assert r_xlsx.status_code == 200
    assert r_xlsx.content.startswith(b"PK")


def test_alertas_operativas_detecta_demurrage_y_deudas_vencidas(entorno_reportes):
    r = entorno_reportes.get("/reportes/alertas-operativas")
    assert r.status_code == 200, r.text
    body = r.json()

    # Demurrage: FAC-CRIT-01 (18 días, CRITICA) y FAC-ADV-02 (9 días, ADVERTENCIA); FAC-OK-03 excluido por EN ALMACÉN
    dem = body["riesgo_demurrage"]
    assert [d["numero_factura"] for d in dem] == ["FAC-CRIT-01", "FAC-ADV-02"]
    assert dem[0]["severidad"] == "CRITICA" and dem[0]["dias_desde_arribo"] == 18
    assert dem[1]["severidad"] == "ADVERTENCIA" and dem[1]["dias_desde_arribo"] == 9

    # Deudas vencidas (> 30 días): solo g1_post (PEN 1200, 45 días). g1_fijo está PAGADO y g1_extra tiene 10 días.
    deudas = body["deudas_vencidas"]
    assert len(deudas) == 1
    assert deudas[0]["numero_documento"] == "F001-00000002"
    assert deudas[0]["saldo_pendiente"] == 1200.0
    assert deudas[0]["moneda"] == Moneda.PEN
    assert body["resumen"]["total_alertas"] == 3
    assert body["resumen"]["total_demurrage_criticas"] == 1
    assert body["resumen"]["deuda_vencida_pen"] == 1200.0
