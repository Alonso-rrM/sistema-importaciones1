"""Rutas HTTP para adjuntar, listar, descargar y eliminar comprobantes (PDF / imagen) en Gastos y Vouchers."""
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

import models
import schemas
from constantes import ROLES_FINANZAS, ROLES_OPERACIONES_Y_FINANZAS, TipoEntidadAdjunto
from dependencies import get_current_user, get_db
from services import adjuntos as servicio_adjuntos

router = APIRouter(prefix="/adjuntos", tags=["Adjuntos"])


def _verificar_permiso_escritura(entidad_tipo: TipoEntidadAdjunto, usuario: models.Usuario) -> None:
    permitidos = ROLES_FINANZAS if entidad_tipo == TipoEntidadAdjunto.VOUCHER else ROLES_OPERACIONES_Y_FINANZAS
    if usuario.id_rol not in permitidos:
        raise HTTPException(status_code=403, detail="No tiene permisos para modificar adjuntos de este módulo.")


@router.get("/{id_adjunto}/archivo")
def descargar_adjunto(
    id_adjunto: int,
    descargar: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    adj, ruta = servicio_adjuntos.obtener_adjunto_y_ruta(db, id_adjunto)
    disposicion = "attachment" if descargar else "inline"
    return FileResponse(
        path=ruta,
        media_type=adj.tipo_mime,
        headers={"Content-Disposition": f'{disposicion}; filename="{adj.nombre_original}"'},
    )


@router.get("/{entidad_tipo}/{entidad_id}", response_model=List[schemas.AdjuntoResponse])
def listar_adjuntos(
    entidad_tipo: TipoEntidadAdjunto,
    entidad_id: int,
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    return servicio_adjuntos.listar_adjuntos(db, entidad_tipo, entidad_id)


@router.post("/{entidad_tipo}/{entidad_id}", response_model=schemas.AdjuntoResponse)
def subir_adjunto(
    entidad_tipo: TipoEntidadAdjunto,
    entidad_id: int,
    request: Request,
    archivo: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    _verificar_permiso_escritura(entidad_tipo, current_user)
    # Leemos máximo TAMANO_MAX_BYTES + 1 para rechazar archivos enormes sin agotar RAM
    contenido = archivo.file.read(servicio_adjuntos.TAMANO_MAX_BYTES + 1)
    return servicio_adjuntos.guardar_adjunto(
        db=db,
        entidad_tipo=entidad_tipo,
        entidad_id=entidad_id,
        nombre_archivo=archivo.filename or "archivo",
        contenido=contenido,
        usuario=current_user,
        endpoint=request.url.path,
        ip=request.client.host if request.client else "IP Desconocida",
    )


@router.delete("/{id_adjunto}")
def eliminar_adjunto(
    id_adjunto: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(get_current_user),
):
    adj = db.query(models.Adjunto).filter(models.Adjunto.id_adjunto == id_adjunto).first()
    if not adj:
        raise HTTPException(status_code=404, detail="Adjunto no encontrado.")
    _verificar_permiso_escritura(TipoEntidadAdjunto(adj.entidad_tipo), current_user)
    servicio_adjuntos.eliminar_adjunto(
        db=db,
        id_adjunto=id_adjunto,
        usuario=current_user,
        endpoint=request.url.path,
        ip=request.client.host if request.client else "IP Desconocida",
    )
    return {"mensaje": "Adjunto eliminado correctamente."}
