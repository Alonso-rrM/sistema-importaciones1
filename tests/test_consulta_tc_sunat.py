"""
Consulta de Tipo de Cambio oficial SUNAT a través de ApiPeru (GET /sunat/tipo-cambio).
Se simula el servicio externo: estas pruebas no salen a internet ni usan base de datos.
"""
from datetime import date, timedelta
from types import SimpleNamespace

import pytest
import requests
from fastapi.testclient import TestClient

import main
from constantes import Rol
from dependencies import get_current_user


@pytest.fixture
def cliente_finanzas(monkeypatch):
    main.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id_usuario=1, id_rol=Rol.FINANZAS, is_active=True
    )
    monkeypatch.setenv("SUNAT_API_TOKEN", "token-de-prueba")
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def simular_apiperu_tc(monkeypatch, status=200, cuerpo=None, error=None, json_error=False):
    llamadas = []

    def falso_post(url, headers=None, json=None, timeout=None):
        llamadas.append({"url": url, "headers": headers, "json": json, "timeout": timeout})
        if error:
            raise error

        def _json():
            if json_error:
                raise ValueError("JSON roto")
            return cuerpo

        return SimpleNamespace(status_code=status, json=_json)

    monkeypatch.setattr(requests, "post", falso_post)
    return llamadas


def respuesta_tc_ok(compra=3.471, venta=3.477, fecha_sunat="2026-04-01"):
    return {
        "success": True,
        "data": {
            "moneda": "USD",
            "fecha_busqueda": fecha_sunat,
            "fecha_sunat": fecha_sunat,
            "compra": compra,
            "venta": venta,
        },
    }


def test_tc_valido_devuelve_compra_y_venta_con_tres_decimales(cliente_finanzas, monkeypatch):
    fecha = "2026-04-01"
    llamadas = simular_apiperu_tc(monkeypatch, cuerpo=respuesta_tc_ok(compra=3.47, venta=3.4775, fecha_sunat=fecha))
    r = cliente_finanzas.get(f"/sunat/tipo-cambio?fecha={fecha}")
    assert r.status_code == 200
    assert r.json() == {
        "fecha": fecha,
        "fecha_sunat": fecha,
        "precio_compra": "3.470",
        "precio_venta": "3.478",
    }
    assert llamadas == [{
        "url": "https://apiperu.dev/api/tipo-de-cambio",
        "headers": {
            "Authorization": "Bearer token-de-prueba",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        "json": {"fecha": fecha, "moneda": "USD"},
        "timeout": 5,
    }]


def test_tc_sin_fecha_consulta_hoy(cliente_finanzas, monkeypatch):
    hoy = date.today().isoformat()
    llamadas = simular_apiperu_tc(monkeypatch, cuerpo=respuesta_tc_ok(fecha_sunat=hoy))
    r = cliente_finanzas.get("/sunat/tipo-cambio")
    assert r.status_code == 200
    assert llamadas[0]["json"]["fecha"] == hoy


def test_tc_fecha_futura_rechazada_sin_consultar(cliente_finanzas, monkeypatch):
    manana = (date.today() + timedelta(days=1)).isoformat()
    llamadas = simular_apiperu_tc(monkeypatch, cuerpo=respuesta_tc_ok())
    r = cliente_finanzas.get(f"/sunat/tipo-cambio?fecha={manana}")
    assert r.status_code == 400 and "futura" in r.json()["detail"]
    assert llamadas == []


def test_tc_sin_token_responde_500(cliente_finanzas, monkeypatch):
    monkeypatch.delenv("SUNAT_API_TOKEN")
    llamadas = simular_apiperu_tc(monkeypatch, cuerpo=respuesta_tc_ok())
    r = cliente_finanzas.get("/sunat/tipo-cambio")
    assert r.status_code == 500 and "no configurado" in r.json()["detail"]
    assert llamadas == []


def test_tc_no_encontrado_responde_404(cliente_finanzas, monkeypatch):
    simular_apiperu_tc(monkeypatch, cuerpo={"success": False})
    r = cliente_finanzas.get("/sunat/tipo-cambio?fecha=2026-04-01")
    assert r.status_code == 404


def test_tc_error_proveedor_responde_502(cliente_finanzas, monkeypatch):
    for codigo in (401, 429, 500):
        simular_apiperu_tc(monkeypatch, status=codigo, cuerpo={})
        r = cliente_finanzas.get("/sunat/tipo-cambio?fecha=2026-04-01")
        assert r.status_code == 502


def test_tc_json_invalido_o_valores_corruptos_responde_502(cliente_finanzas, monkeypatch):
    simular_apiperu_tc(monkeypatch, json_error=True)
    assert cliente_finanzas.get("/sunat/tipo-cambio?fecha=2026-04-01").status_code == 502

    simular_apiperu_tc(monkeypatch, cuerpo=respuesta_tc_ok(compra="abc", venta=3.5))
    assert cliente_finanzas.get("/sunat/tipo-cambio?fecha=2026-04-01").status_code == 502


def test_tc_servicio_caido_responde_503(cliente_finanzas, monkeypatch):
    simular_apiperu_tc(monkeypatch, error=requests.exceptions.Timeout("timeout"))
    r = cliente_finanzas.get("/sunat/tipo-cambio?fecha=2026-04-01")
    assert r.status_code == 503


def test_tc_solo_finanzas_y_admin(monkeypatch):
    main.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id_usuario=2, id_rol=Rol.OPERACIONES, is_active=True
    )
    monkeypatch.setenv("SUNAT_API_TOKEN", "token-de-prueba")
    try:
        r = TestClient(main.app).get("/sunat/tipo-cambio")
        assert r.status_code == 403
    finally:
        main.app.dependency_overrides.clear()
