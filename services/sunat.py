"""
Cliente de consultas a SUNAT a través de ApiPeru (RUC y Tipo de Cambio oficial).

Toda la comunicación con el servicio externo está aquí: la ruta HTTP solo traduce el resultado.
Si algún día se cambia de proveedor, se modifica este archivo y nada más.
"""
import os
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

import requests

from constantes import Moneda
from domain.razon_social import acortar_razon_social
from domain.validaciones import ValorInvalido, normalizar_ruc

URL_CONSULTA_RUC = "https://apiperu.dev/api/ruc/{ruc}"
URL_CONSULTA_TC = "https://apiperu.dev/api/tipo-de-cambio"
TIEMPO_ESPERA_SEGUNDOS = 5
TRES_DECIMALES = Decimal("0.001")

# Estado y condición del contribuyente SEGÚN SUNAT (no son valores del sistema).
ESTADO_CONTRIBUYENTE_ACTIVO = "ACTIVO"  # literal-permitido: dato de SUNAT
CONDICION_CONTRIBUYENTE_HABIDO = "HABIDO"


class ErrorConsultaRuc(Exception):
    """Fallo de la consulta, con el código HTTP y el mensaje que deben llegar a la usuaria."""

    def __init__(self, status_code: int, detalle: str):
        super().__init__(detalle)
        self.status_code = status_code
        self.detalle = detalle


def validar_formato_ruc(ruc: str) -> None:
    """Un RUC mal digitado (largo, prefijo o dígito verificador) no se consulta: se avisa de inmediato."""
    try:
        normalizar_ruc(ruc)
    except ValorInvalido as exc:
        raise ErrorConsultaRuc(400, str(exc)) from None


def consultar_ruc(ruc: str) -> dict:
    """
    Consulta un RUC y devuelve razón social, nombre sugerido, estado y condición.
    Lanza ErrorConsultaRuc si el RUC no es válido, no existe, no está activo y habido, o si el servicio falla.
    """
    validar_formato_ruc(ruc)

    token = os.getenv("SUNAT_API_TOKEN")
    if not token:
        raise ErrorConsultaRuc(500, "Token de SUNAT (ApiPeru) no configurado en el servidor.")

    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    try:
        response = requests.get(URL_CONSULTA_RUC.format(ruc=ruc), headers=headers, timeout=TIEMPO_ESPERA_SEGUNDOS)
    except requests.exceptions.RequestException:
        raise ErrorConsultaRuc(503, "El servicio de consulta no está disponible temporalmente.") from None

    if response.status_code == 404:
        raise ErrorConsultaRuc(404, "RUC no encontrado en SUNAT.")
    if response.status_code != 200:
        # Un 401/402/429 del proveedor es problema del servicio, no de la sesión de la usuaria: se informa como 502.
        raise ErrorConsultaRuc(502, "El servicio de consulta de RUC no respondió correctamente. Intente más tarde.")

    try:
        res_json = response.json()
    except ValueError:
        raise ErrorConsultaRuc(502, "El servicio de consulta de RUC respondió algo inesperado.") from None
    if not isinstance(res_json, dict) or not res_json.get("success"):
        raise ErrorConsultaRuc(404, "RUC no encontrado en SUNAT.")

    data = res_json.get("data") or {}
    estado, condicion = data.get("estado"), data.get("condicion")
    if estado != ESTADO_CONTRIBUYENTE_ACTIVO:
        raise ErrorConsultaRuc(400, f"El RUC está {estado}. No se puede operar.")
    if condicion != CONDICION_CONTRIBUYENTE_HABIDO:
        raise ErrorConsultaRuc(400, f"El RUC tiene condición {condicion}.")

    razon_social = data.get("nombre_o_razon_social") or ""
    return {
        "razon_social": razon_social,
        "nombre_sugerido": acortar_razon_social(razon_social),
        "estado": estado,
        "condicion": condicion,
    }


ErrorConsultaSunat = ErrorConsultaRuc


def _parsear_tc_sunat(valor) -> Decimal | None:
    if valor is None:
        return None
    try:
        dec = Decimal(str(valor).strip()).quantize(TRES_DECIMALES, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError):
        return None
    return dec if dec > 0 else None


def consultar_tipo_cambio_sunat(fecha: date | None = None) -> dict:
    """
    Consulta el tipo de cambio oficial SUNAT (USD/PEN) para una fecha (por defecto hoy) vía ApiPeru.
    Devuelve fecha consultada, fecha publicada por SUNAT y precios de compra/venta exactos (3 decimales).
    """
    fecha_consulta = fecha or date.today()
    if fecha_consulta > date.today():
        raise ErrorConsultaSunat(400, "No se puede consultar el tipo de cambio de una fecha futura.")

    token = os.getenv("SUNAT_API_TOKEN")
    if not token:
        raise ErrorConsultaSunat(500, "Token de SUNAT (ApiPeru) no configurado en el servidor.")

    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    try:
        response = requests.post(
            URL_CONSULTA_TC,
            headers=headers,
            json={"fecha": fecha_consulta.isoformat(), "moneda": Moneda.USD},
            timeout=TIEMPO_ESPERA_SEGUNDOS,
        )
    except requests.exceptions.RequestException:
        raise ErrorConsultaSunat(503, "El servicio de consulta de tipo de cambio no está disponible temporalmente.") from None

    if response.status_code == 404:
        raise ErrorConsultaSunat(404, f"No se encontró tipo de cambio SUNAT para la fecha {fecha_consulta.isoformat()}.")
    if response.status_code != 200:
        raise ErrorConsultaSunat(502, "El servicio de consulta de tipo de cambio no respondió correctamente. Intente más tarde.")

    try:
        res_json = response.json()
    except ValueError:
        raise ErrorConsultaSunat(502, "El servicio de consulta de tipo de cambio respondió algo inesperado.") from None
    if not isinstance(res_json, dict) or not res_json.get("success"):
        raise ErrorConsultaSunat(404, f"No se encontró tipo de cambio SUNAT para la fecha {fecha_consulta.isoformat()}.")

    data = res_json.get("data") or {}
    compra = _parsear_tc_sunat(data.get("compra") if data.get("compra") is not None else data.get("precio_compra"))
    venta = _parsear_tc_sunat(data.get("venta") if data.get("venta") is not None else data.get("precio_venta"))
    if compra is None or venta is None:
        raise ErrorConsultaSunat(502, "El servicio de consulta devolvió valores de tipo de cambio inválidos.")

    return {
        "fecha": fecha_consulta.isoformat(),
        "fecha_sunat": data.get("fecha_sunat") or data.get("fecha") or fecha_consulta.isoformat(),
        "precio_compra": f"{compra:.3f}",
        "precio_venta": f"{venta:.3f}",
    }
