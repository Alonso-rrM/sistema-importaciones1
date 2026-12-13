"""Pruebas unitarias de observabilidad (X-Request-ID, logging rotativo y verificar_salud)."""
import logging
from unittest.mock import MagicMock

from services.observabilidad import (
    configurar_logging,
    normalizar_request_id,
    request_id_actual,
    verificar_salud,
)


def test_normalizar_request_id_acepta_seguros_y_descarta_invalidos():
    assert normalizar_request_id("req-abc_123.9") == "req-abc_123.9"
    generado_vacio = normalizar_request_id(None)
    assert len(generado_vacio) == 12 and generado_vacio.isalnum()
    # Caracteres de inyección en logs (\n, espacios) se descartan y se genera uno limpio
    generado_invalido = normalizar_request_id("abc\nFAKE LOG")
    assert "\n" not in generado_invalido and generado_invalido != "abc\nFAKE LOG"


def test_logging_escribe_archivo_con_request_id(tmp_path, monkeypatch):
    logger = logging.getLogger("erp")
    handlers_previos = list(logger.handlers)
    config_previa = getattr(logger, "_erp_configurado", False)
    try:
        logger.handlers.clear()
        logger._erp_configurado = False
        monkeypatch.setenv("LOG_DIR", str(tmp_path))
        monkeypatch.setenv("LOG_LEVEL", "INFO")

        configurar_logging()
        token = request_id_actual.set("prueba-req-42")
        try:
            logger.error("Mensaje de prueba para erp.log")
        finally:
            request_id_actual.reset(token)

        for h in logger.handlers:
            h.flush()
            h.close()

        archivo = tmp_path / "erp.log"
        assert archivo.exists()
        contenido = archivo.read_text(encoding="utf-8")
        assert "req=prueba-req-42" in contenido
        assert "Mensaje de prueba para erp.log" in contenido
    finally:
        logger.handlers.clear()
        for h in handlers_previos:
            logger.addHandler(h)
        logger._erp_configurado = config_previa


def test_verificar_salud_devuelve_estado_y_migracion():
    db = MagicMock()
    resultado_migracion = MagicMock()
    resultado_migracion.scalar.return_value = "e5b9c3d1a7f2"
    db.execute.side_effect = [MagicMock(), resultado_migracion]

    salud = verificar_salud(db)
    assert salud["estado"] == "ok"
    assert salud["base_de_datos"] == "conectada"
    assert salud["migracion"] == "e5b9c3d1a7f2"
    assert isinstance(salud["latencia_bd_ms"], float)
