"""Integraciones con servicios externos (consulta de RUC y tipo de cambio en SUNAT)."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request

import models
from constantes import ROLES_FINANZAS
from dependencies import RoleChecker, get_current_user, limiter
from services.sunat import ErrorConsultaRuc, ErrorConsultaSunat, consultar_ruc, consultar_tipo_cambio_sunat

router = APIRouter()


@router.get("/sunat/ruc/{ruc}", tags=["Integraciones"])
@limiter.limit("30/minute")  # Protege la cuota del token de ApiPeru
def consultar_ruc_sunat(request: Request, ruc: str, current_user: models.Usuario = Depends(get_current_user)):
    try:
        return consultar_ruc(ruc)
    except ErrorConsultaRuc as e:
        raise HTTPException(status_code=e.status_code, detail=e.detalle) from None


@router.get("/sunat/tipo-cambio", tags=["Integraciones"])
@limiter.limit("30/minute")
def consultar_tc_sunat(
    request: Request,
    fecha: date | None = None,
    current_user: models.Usuario = Depends(RoleChecker(ROLES_FINANZAS)),
):
    try:
        return consultar_tipo_cambio_sunat(fecha)
    except ErrorConsultaSunat as e:
        raise HTTPException(status_code=e.status_code, detail=e.detalle) from None
