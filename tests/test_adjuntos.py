"""
Pruebas de adjuntos (PDF / imágenes) en Gastos y Vouchers:
subida, listado, descarga, eliminación, validación de formato/firma binaria, límite 5 MB y permisos RBAC.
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
from constantes import EstadoPago, Moneda, Rol, TipoEntidadAdjunto
from dependencies import get_current_user, get_db

TABLAS_ADJUNTOS = [
    models.CatRol.__table__,
    models.Usuario.__table__,
    models.CatImportador.__table__,
    models.CatBanco.__table__,
    models.CatConceptoPago.__table__,
    models.MaestroImportacion.__table__,
    models.DetalleDam.__table__,
    models.VoucherBancario.__table__,
    models.RegistroGasto.__table__,
    models.Adjunto.__table__,
    models.AuditLog.__table__,
]

PDF_MINIMO = b"%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n"
PNG_MINIMO = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


@pytest.fixture
def entorno_adjuntos(tmp_path, monkeypatch):
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path))
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with engine.begin() as conn:
        for tabla in TABLAS_ADJUNTOS:
            conn.execute(CreateTable(tabla))
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    with SessionLocal() as db:
        imp = models.CatImportador(nombre="IMP ADJUNTOS S.A.C.", ruc="20100047218")
        banco = models.CatBanco(nombre="BBVA")
        concepto = models.CatConceptoPago(nombre="ALMACENAJE")
        db.add_all([imp, banco, concepto])
        db.flush()

        m = models.MaestroImportacion(numero_factura="CONT-ADJ-1", id_importador=imp.id_importador)
        db.add(m)
        db.flush()

        d = models.DetalleDam(id_maestro=m.id_maestro, numero_de_dam="118-2026-10-000777")
        db.add(d)
        db.flush()

        g = models.RegistroGasto(
            id_dam=d.id_dam, id_concepto=concepto.id_concepto,
            monto_original=Decimal("200.00"), moneda=Moneda.USD, estado_pago=EstadoPago.PENDIENTE,
        )
        v = models.VoucherBancario(
            banco_id=banco.id_banco, id_importador=imp.id_importador,
            numero_operacion="OP-ADJ-1", monto_total=Decimal("500.00"),
            saldo_disponible=Decimal("500.00"), moneda=Moneda.USD,
            fecha_transferencia=date.today(),
        )
        db.add_all([g, v])
        db.commit()
        ids = {"gasto": g.id_gasto, "voucher": v.id_voucher}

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
    yield TestClient(main.app), tmp_path, ids
    main.app.dependency_overrides.clear()


def test_subir_listar_descargar_y_eliminar_pdf_en_gasto(entorno_adjuntos):
    client, tmp_path, ids = entorno_adjuntos
    r_up = client.post(
        f"/adjuntos/{TipoEntidadAdjunto.GASTO}/{ids['gasto']}",
        files={"archivo": ("../../factura 001.pdf", PDF_MINIMO, "application/pdf")},
    )
    assert r_up.status_code == 200, r_up.text
    adj = r_up.json()
    assert adj["nombre_original"] == "factura 001.pdf"
    assert adj["tipo_mime"] == "application/pdf"
    assert adj["tamano_bytes"] == len(PDF_MINIMO)

    # Listado
    r_list = client.get(f"/adjuntos/{TipoEntidadAdjunto.GASTO}/{ids['gasto']}")
    assert r_list.status_code == 200
    assert len(r_list.json()) == 1

    # Descarga
    r_dl = client.get(f"/adjuntos/{adj['id_adjunto']}/archivo")
    assert r_dl.status_code == 200
    assert r_dl.content == PDF_MINIMO
    assert "inline" in r_dl.headers["content-disposition"]

    # Eliminación borra también el archivo físico
    archivos_antes = list(tmp_path.iterdir())
    assert len(archivos_antes) == 1
    r_del = client.delete(f"/adjuntos/{adj['id_adjunto']}")
    assert r_del.status_code == 200
    assert list(tmp_path.iterdir()) == []


def test_rechaza_archivo_falso_y_supera_limite(entorno_adjuntos):
    client, _tmp, ids = entorno_adjuntos
    # Archivo con extensión .pdf pero contenido ejecutable/texto
    r_fake = client.post(
        f"/adjuntos/{TipoEntidadAdjunto.VOUCHER}/{ids['voucher']}",
        files={"archivo": ("voucher.pdf", b"esto no es un pdf", "application/pdf")},
    )
    assert r_fake.status_code == 400 and "formato indicado" in r_fake.json()["detail"]

    # Extensión prohibida
    r_ext = client.post(
        f"/adjuntos/{TipoEntidadAdjunto.VOUCHER}/{ids['voucher']}",
        files={"archivo": ("script.exe", b"MZ...", "application/octet-stream")},
    )
    assert r_ext.status_code == 400 and "Formato no permitido" in r_ext.json()["detail"]

    # Excede 5 MB
    gigante = b"%PDF-1.4\n" + (b"0" * (5 * 1024 * 1024))
    r_big = client.post(
        f"/adjuntos/{TipoEntidadAdjunto.VOUCHER}/{ids['voucher']}",
        files={"archivo": ("grande.pdf", gigante, "application/pdf")},
    )
    assert r_big.status_code == 400 and "5 MB" in r_big.json()["detail"]


def test_rbac_operaciones_puede_subir_a_gasto_pero_no_a_voucher(entorno_adjuntos):
    client, _tmp, ids = entorno_adjuntos
    main.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id_usuario=2, id_rol=Rol.OPERACIONES, username="logistica", is_active=True
    )
    r_gasto = client.post(
        f"/adjuntos/{TipoEntidadAdjunto.GASTO}/{ids['gasto']}",
        files={"archivo": ("foto.png", PNG_MINIMO, "image/png")},
    )
    assert r_gasto.status_code == 200

    r_voucher = client.post(
        f"/adjuntos/{TipoEntidadAdjunto.VOUCHER}/{ids['voucher']}",
        files={"archivo": ("foto.png", PNG_MINIMO, "image/png")},
    )
    assert r_voucher.status_code == 403
