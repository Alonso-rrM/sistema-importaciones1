"""
Observabilidad del backend: trazabilidad por petición (X-Request-ID), archivo de errores rotativo
(logs/erp.log) y verificación de salud (GET /health).
"""
from contextvars import ContextVar
import logging
from logging.handlers import TimedRotatingFileHandler
import os
from pathlib import Path
import re
import time
import uuid

from sqlalchemy import text
from sqlalchemy.orm import Session

request_id_actual: ContextVar[str] = ContextVar("request_id_actual", default="-")

_PATRON_REQUEST_ID = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")
_FORMATO_LOG = "%(asctime)s | %(levelname)s | req=%(request_id)s | %(name)s | %(message)s"


class _FiltroRequestId(logging.Filter):
    """Adjunta el X-Request-ID de la petición actual a cada línea del log."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_actual.get()
        return True


def normalizar_request_id(valor: str | None) -> str:
    """Usa el X-Request-ID del proxy si tiene formato seguro; si no, genera uno corto."""
    if valor and _PATRON_REQUEST_ID.match(valor.strip()):
        return valor.strip()
    return uuid.uuid4().hex[:12]


def configurar_logging() -> logging.Logger:
    """
    Configura el logger 'erp' con rotación diaria en <LOG_DIR>/erp.log (conserva 30 días)
    y salida en consola. Es idempotente: llamarlo varias veces no duplica handlers.
    """
    logger = logging.getLogger("erp")
    if getattr(logger, "_erp_configurado", False):
        return logger

    nivel_nombre = os.getenv("LOG_LEVEL", "INFO").strip().upper()
    nivel = getattr(logging, nivel_nombre, logging.INFO)
    logger.setLevel(nivel)
    logger.propagate = False

    formateador = logging.Formatter(_FORMATO_LOG, datefmt="%Y-%m-%d %H:%M:%S")
    filtro = _FiltroRequestId()

    consola = logging.StreamHandler()
    consola.setFormatter(formateador)
    consola.addFilter(filtro)
    logger.addHandler(consola)

    # En pruebas o entornos sin escritura se puede desactivar el archivo con LOG_DIR=""
    carpeta_logs = os.getenv("LOG_DIR", "logs").strip()
    if carpeta_logs:
        try:
            ruta = Path(carpeta_logs)
            ruta.mkdir(parents=True, exist_ok=True)
            archivo = TimedRotatingFileHandler(
                ruta / "erp.log",
                when="midnight",
                interval=1,
                backupCount=30,
                encoding="utf-8",
            )
            archivo.setFormatter(formateador)
            archivo.addFilter(filtro)
            logger.addHandler(archivo)
        except OSError:
            logger.warning("No se pudo abrir %s/erp.log; los errores se registrarán solo en consola.", carpeta_logs)

    logger._erp_configurado = True
    return logger


def verificar_salud(db: Session) -> dict:
    """Comprueba conectividad real a PostgreSQL, latencia y revisión de Alembic."""
    inicio = time.perf_counter()
    db.execute(text("SELECT 1"))
    latencia_ms = round((time.perf_counter() - inicio) * 1000, 2)

    migracion = None
    try:
        migracion = db.execute(text("SELECT version_num FROM alembic_version LIMIT 1")).scalar()
    except Exception:
        migracion = None

    return {
        "estado": "ok",
        "base_de_datos": "conectada",
        "latencia_bd_ms": latencia_ms,
        "migracion": migracion,
    }
