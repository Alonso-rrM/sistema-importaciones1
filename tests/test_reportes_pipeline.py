"""
Verifica que TODOS los estados físicos de StatusLlegada (incluyendo RETIRO PROGRAMADO)
se clasifiquen correctamente en GET /reportes/analytics-cockpit y nunca caigan por error en EN_TRANSITO.
"""
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from sqlalchemy.schema import CreateTable

import main
import models
from constantes import EstadoDocumentario, Rol, StatusLlegada
from dependencies import get_current_user, get_db

TABLAS_PIPELINE = [
    models.CatImportador.__table__,
    models.CatConceptoPago.__table__,
    models.MaestroImportacion.__table__,
    models.DetalleDam.__table__,
    models.RegistroGasto.__table__,
    models.RegistroPago.__table__,
    models.AuditLog.__table__,
]


def test_pipeline_cubre_todos_los_status_llegada_sin_caer_en_transito():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with engine.begin() as conn:
        for tabla in TABLAS_PIPELINE:
            conn.execute(CreateTable(tabla))
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    with SessionLocal() as db:
        imp = models.CatImportador(nombre="IMP PIPELINE S.A.C.", ruc="20100047218")
        db.add(imp)
        db.flush()
        for idx, status in enumerate(StatusLlegada, start=1):
            db.add(models.MaestroImportacion(
                numero_factura=f"CONT-{idx:03d}",
                id_importador=imp.id_importador,
                status_llegada=status,
                estado_documentario=(
                    EstadoDocumentario.ATENCION_TOTAL if status == StatusLlegada.EN_ALMACEN else EstadoDocumentario.EN_PROCESO
                ),
            ))
        db.commit()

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
        r = TestClient(main.app).get("/reportes/analytics-cockpit")
        assert r.status_code == 200, r.text
        p = r.json()["pipeline_logistico"]

        assert p["total_contenedores"] == len(StatusLlegada)
        # Solo el contenedor realmente EN TRÁNSITO debe contarse ahí (jamás RETIRO PROGRAMADO)
        assert p["en_transito"] == 1
        assert p["en_puerto"] == 1
        assert p["en_almacen_temporal"] == 1
        assert p["pendiente_descarga"] == 1
        assert p["retiro_programado"] == 1
        assert p["en_almacen_temporal_y_retiro"] == 3
        assert p["en_almacen_final"] == 1
        assert p["con_levante"] == 1

        # Las 4 etapas físicas mostradas en la tarjeta siempre suman exactamente el total de contenedores
        assert (
            p["en_transito"]
            + p["en_puerto"]
            + p["en_almacen_temporal_y_retiro"]
            + p["en_almacen_final"]
        ) == p["total_contenedores"]
    finally:
        main.app.dependency_overrides.clear()
