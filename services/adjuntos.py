"""
Servicio de adjuntos (PDF e imágenes de facturas y vouchers bancarios).

Seguridad:
- Límite de 5 MB por archivo.
- Solo extensiones .pdf, .jpg, .jpeg, .png, .webp verificadas por firma binaria (magic bytes).
- Nombre físico en disco basado en UUID (nunca el nombre subido por la usuaria: sin path traversal).
- Carpeta configurable vía UPLOAD_DIR (por defecto 'uploads').
"""
import json
import os
import re
import uuid
from pathlib import Path

from sqlalchemy.orm import Session

import models
from constantes import AccionAuditoria, EstadoRegistro, TipoEntidadAdjunto
from services.audit import registrar_auditoria_sync
from services.errores import ErrorDeNegocio

TAMANO_MAX_BYTES = 5 * 1024 * 1024  # 5 MB

TIPOS_PERMITIDOS = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


def carpeta_adjuntos() -> Path:
    base = Path(os.getenv("UPLOAD_DIR", "uploads")).resolve()
    base.mkdir(parents=True, exist_ok=True)
    return base


def _sanitizar_nombre_visible(nombre: str) -> str:
    limpio = os.path.basename((nombre or "").strip())
    limpio = re.sub(r"[^\w.\- ()]+", "_", limpio).strip()
    return (limpio or "archivo")[:200]


def _firma_coincide(ext: str, contenido: bytes) -> bool:
    if ext == ".pdf":
        return contenido.startswith(b"%PDF-")
    if ext == ".png":
        return contenido.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in (".jpg", ".jpeg"):
        return contenido.startswith(b"\xff\xd8\xff")
    if ext == ".webp":
        return len(contenido) >= 12 and contenido[:4] == b"RIFF" and contenido[8:12] == b"WEBP"
    return False


def verificar_entidad_existe(db: Session, entidad_tipo: TipoEntidadAdjunto, entidad_id: int) -> None:
    if entidad_tipo == TipoEntidadAdjunto.GASTO:
        existe = db.query(models.RegistroGasto.id_gasto).filter(
            models.RegistroGasto.id_gasto == entidad_id,
            models.RegistroGasto.estado_registro == EstadoRegistro.ACTIVO,
        ).first()
        if not existe:
            raise ErrorDeNegocio(404, "El gasto especificado no existe.")
    elif entidad_tipo == TipoEntidadAdjunto.VOUCHER:
        existe = db.query(models.VoucherBancario.id_voucher).filter(
            models.VoucherBancario.id_voucher == entidad_id,
            models.VoucherBancario.estado_registro == EstadoRegistro.ACTIVO,
        ).first()
        if not existe:
            raise ErrorDeNegocio(404, "El voucher especificado no existe.")


def listar_adjuntos(db: Session, entidad_tipo: TipoEntidadAdjunto, entidad_id: int) -> list[models.Adjunto]:
    return (
        db.query(models.Adjunto)
        .filter(
            models.Adjunto.entidad_tipo == entidad_tipo,
            models.Adjunto.entidad_id == entidad_id,
        )
        .order_by(models.Adjunto.created_at.desc(), models.Adjunto.id_adjunto.desc())
        .all()
    )


def guardar_adjunto(
    db: Session,
    entidad_tipo: TipoEntidadAdjunto,
    entidad_id: int,
    nombre_archivo: str,
    contenido: bytes,
    usuario: models.Usuario,
    endpoint: str,
    ip: str,
) -> models.Adjunto:
    verificar_entidad_existe(db, entidad_tipo, entidad_id)

    if not contenido:
        raise ErrorDeNegocio(400, "El archivo está vacío.")
    if len(contenido) > TAMANO_MAX_BYTES:
        raise ErrorDeNegocio(400, "El archivo supera el límite permitido de 5 MB.")

    ext = Path(nombre_archivo or "").suffix.lower()
    if ext not in TIPOS_PERMITIDOS:
        raise ErrorDeNegocio(400, "Formato no permitido. Solo se aceptan archivos PDF, JPG, PNG o WEBP.")
    if not _firma_coincide(ext, contenido):
        raise ErrorDeNegocio(400, "El contenido del archivo no corresponde al formato indicado.")

    nombre_visible = _sanitizar_nombre_visible(nombre_archivo)
    nombre_guardado = f"{uuid.uuid4().hex}{ext}"
    base = carpeta_adjuntos()
    destino = (base / nombre_guardado).resolve()
    if not destino.is_relative_to(base):
        raise ErrorDeNegocio(400, "Ruta de almacenamiento inválida.")

    destino.write_bytes(contenido)
    try:
        adj = models.Adjunto(
            entidad_tipo=entidad_tipo,
            entidad_id=entidad_id,
            nombre_original=nombre_visible,
            nombre_guardado=nombre_guardado,
            tipo_mime=TIPOS_PERMITIDOS[ext],
            tamano_bytes=len(contenido),
            subido_por=usuario.id_usuario,
        )
        db.add(adj)
        db.flush()
        registrar_auditoria_sync(
            db=db,
            id_usuario=usuario.id_usuario,
            endpoint=endpoint,
            accion=AccionAuditoria.SUBIDA_ADJUNTO,
            detalles=json.dumps({
                "id_adjunto": adj.id_adjunto,
                "entidad_tipo": entidad_tipo.value,
                "entidad_id": entidad_id,
                "nombre_original": nombre_visible,
                "tamano_bytes": len(contenido),
            }),
            ip_address=ip,
        )
        db.commit()
        db.refresh(adj)
        return adj
    except Exception:
        db.rollback()
        if destino.exists():
            destino.unlink(missing_ok=True)
        raise


def obtener_adjunto_y_ruta(db: Session, id_adjunto: int) -> tuple[models.Adjunto, Path]:
    adj = db.query(models.Adjunto).filter(models.Adjunto.id_adjunto == id_adjunto).first()
    if not adj:
        raise ErrorDeNegocio(404, "Adjunto no encontrado.")
    base = carpeta_adjuntos()
    ruta = (base / adj.nombre_guardado).resolve()
    if not ruta.is_relative_to(base) or not ruta.is_file():
        raise ErrorDeNegocio(404, "El archivo físico ya no se encuentra disponible en el servidor.")
    return adj, ruta


def eliminar_adjunto(
    db: Session,
    id_adjunto: int,
    usuario: models.Usuario,
    endpoint: str,
    ip: str,
) -> models.Adjunto:
    adj = db.query(models.Adjunto).filter(models.Adjunto.id_adjunto == id_adjunto).first()
    if not adj:
        raise ErrorDeNegocio(404, "Adjunto no encontrado.")

    base = carpeta_adjuntos()
    ruta = (base / adj.nombre_guardado).resolve()

    registrar_auditoria_sync(
        db=db,
        id_usuario=usuario.id_usuario,
        endpoint=endpoint,
        accion=AccionAuditoria.ELIMINACION_ADJUNTO,
        detalles=json.dumps({
            "id_adjunto": adj.id_adjunto,
            "entidad_tipo": adj.entidad_tipo,
            "entidad_id": adj.entidad_id,
            "nombre_original": adj.nombre_original,
        }),
        ip_address=ip,
    )
    db.delete(adj)
    db.commit()

    if ruta.is_relative_to(base) and ruta.is_file():
        ruta.unlink(missing_ok=True)
    return adj
