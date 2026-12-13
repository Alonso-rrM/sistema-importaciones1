from typing import List
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
import io

import models
import schemas
from dependencies import get_db, get_current_user, RoleChecker
from routers.catalogo_generico import DefinicionCatalogo, registrar_catalogo
from services.carga_masiva import ALIAS_COLUMNA_NOMBRE, CONSTRUCTORES, construir_registro
from domain.conceptos import clase_aduanera_sugerida
from domain.validaciones import limpiar_texto, normalizar_ruc, normalizar_ruc_opcional
from services.errores import rechazar_si_invalido
from constantes import (
    CategoriaProveedor, EstadoRegistro, ROLES_FINANZAS, ROLES_OPERACIONES, ROLES_OPERACIONES_Y_FINANZAS, ROLES_SOLO_ADMIN,
)

# Matriz RBAC de escritura en catálogos (1: Admin, 2: Logística, 3: Tesorería, 4: Auditoría = solo lectura)
ROLES_OPERATIVOS = ROLES_OPERACIONES_Y_FINANZAS   # importadores, proveedores, agentes, almacenes
ROLES_TESORERIA = ROLES_FINANZAS                 # bancos
ROLES_CONFIG = ROLES_OPERACIONES                 # conceptos y tipos de documento (alimentan la máquina de estados y el motor financiero)

router = APIRouter(tags=["Catalogos"])

# ==========================================
# 1. ROLES
# ==========================================
@router.post("/roles/", response_model=schemas.CatRol)
def crear_rol(
    rol: schemas.CatRolCreate, 
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(RoleChecker(ROLES_SOLO_ADMIN))
):
    nuevo_rol = models.CatRol(**rol.model_dump())
    db.add(nuevo_rol)
    db.commit()
    db.refresh(nuevo_rol)
    return nuevo_rol

# ==========================================
# 2-7. CATÁLOGOS ESTÁNDAR (rutas generadas por routers/catalogo_generico.py)
# ==========================================
MENSAJE_NOMBRE_O_RUC_DUPLICADO = "Error: El Nombre o RUC ya están registrados."


def _concepto_alta(datos: dict) -> dict:
    # Si no se indica la clase aduanera, se propone una según el nombre
    if datos.get("clase_aduanera") is None:
        datos["clase_aduanera"] = clase_aduanera_sugerida(datos.get("nombre"))
    return datos


def _concepto_cambio(datos: dict, registro=None) -> dict:
    # La clase nunca queda vacía ni se recalcula al renombrar: solo cambia si se envía un valor
    if datos.get("clase_aduanera") is None:
        datos.pop("clase_aduanera", None)
    return datos



def _sin_formato(ruc) -> str:
    return "".join(str(ruc or "").split()).replace("-", "")


def _ruc_peruano_cambio(datos: dict, registro) -> dict:
    """Agentes e importadores: el RUC se valida solo si cambia (puede haber RUC antiguos sin validar)."""
    if "ruc" in datos:
        if _sin_formato(datos["ruc"]) == _sin_formato(registro.ruc):
            datos.pop("ruc")
        else:
            datos["ruc"] = rechazar_si_invalido(normalizar_ruc, datos["ruc"])
    return datos


def _ruc_proveedor_cambio(datos: dict, registro) -> dict:
    """
    Proveedores: el RUC se valida si cambia él o la categoría. Peruanos (nacionales y el Estado): RUC opcional
    pero válido. Del exterior: identificación tributaria libre.
    """
    if "ruc" not in datos:
        return datos
    categoria = datos.get("categoria") or registro.categoria
    if _sin_formato(datos["ruc"]) == _sin_formato(registro.ruc) and categoria == registro.categoria:
        datos.pop("ruc")
    elif categoria == CategoriaProveedor.INTERNACIONAL:
        datos["ruc"] = limpiar_texto(datos["ruc"])
    else:
        datos["ruc"] = rechazar_si_invalido(normalizar_ruc_opcional, datos["ruc"])
    return datos


CATALOGOS_ESTANDAR = [
    DefinicionCatalogo(
        ruta="bancos", modelo=models.CatBanco, campo_id="id_banco",
        esquema=schemas.CatBanco, esquema_alta=schemas.CatBancoCreate, esquema_cambio=schemas.CatBancoUpdate,
        roles_escritura=ROLES_TESORERIA, singular="banco", plural="bancos",
        nombre_con_articulo="El banco", no_encontrado="Banco no encontrado",
        duplicado_alta="Error: El nombre del banco ya está registrado.",
        duplicado_cambio="Error: El nombre del banco ya está registrado.",
    ),
    DefinicionCatalogo(
        ruta="agentes", modelo=models.CatAgente, campo_id="id_agente",
        esquema=schemas.CatAgente, esquema_alta=schemas.CatAgenteCreate, esquema_cambio=schemas.CatAgenteUpdate,
        roles_escritura=ROLES_OPERATIVOS, singular="agente", plural="agentes",
        nombre_con_articulo="La agencia", no_encontrado="Agencia no encontrada",
        duplicado_alta="Error: El nombre de la agencia ya está registrado.",
        duplicado_cambio="Error: El nombre de la agencia ya está registrado.",
    ),
    DefinicionCatalogo(
        ruta="proveedores", modelo=models.CatProveedor, campo_id="id_proveedor",
        esquema=schemas.CatProveedor, esquema_alta=schemas.CatProveedorCreate, esquema_cambio=schemas.CatProveedorUpdate,
        roles_escritura=ROLES_OPERATIVOS, singular="proveedor", plural="proveedores",
        nombre_con_articulo="El proveedor", no_encontrado="Proveedor no encontrado",
        duplicado_alta=MENSAJE_NOMBRE_O_RUC_DUPLICADO, duplicado_cambio=MENSAJE_NOMBRE_O_RUC_DUPLICADO,
        preparar_cambio=_ruc_proveedor_cambio,
    ),
    DefinicionCatalogo(
        ruta="almacenes", modelo=models.CatAlmacen, campo_id="id_almacen",
        esquema=schemas.CatAlmacen, esquema_alta=schemas.CatAlmacenCreate, esquema_cambio=schemas.CatAlmacenUpdate,
        roles_escritura=ROLES_OPERATIVOS, singular="almacen", plural="almacenes",
        nombre_con_articulo="El almacén", no_encontrado="Almacén no encontrado",
        duplicado_alta="Error: El nombre del almacén ya está registrado.",
        duplicado_cambio="Error: El nombre del almacén ya está registrado.",
    ),
    DefinicionCatalogo(
        ruta="importadores", modelo=models.CatImportador, campo_id="id_importador",
        esquema=schemas.CatImportador, esquema_alta=schemas.CatImportadorCreate, esquema_cambio=schemas.CatImportadorUpdate,
        roles_escritura=ROLES_OPERATIVOS, singular="importador", plural="importadores",
        nombre_con_articulo="El importador", no_encontrado="Importador no encontrado",
        duplicado_alta=MENSAJE_NOMBRE_O_RUC_DUPLICADO, duplicado_cambio=MENSAJE_NOMBRE_O_RUC_DUPLICADO,
        preparar_cambio=_ruc_peruano_cambio,
    ),
    DefinicionCatalogo(
        ruta="conceptos", modelo=models.CatConceptoPago, campo_id="id_concepto",
        esquema=schemas.CatConceptoPago, esquema_alta=schemas.CatConceptoPagoCreate, esquema_cambio=schemas.CatConceptoPagoUpdate,
        roles_escritura=ROLES_CONFIG, singular="concepto", plural="conceptos",
        nombre_con_articulo="El concepto", no_encontrado="Concepto no encontrado",
        duplicado_alta="Error al crear el concepto. Verifica que no esté duplicado.",
        duplicado_cambio="Error: El nombre del concepto ya existe.",
        preparar_alta=_concepto_alta, preparar_cambio=_concepto_cambio,
    ),
]

for _definicion in CATALOGOS_ESTANDAR:
    registrar_catalogo(router, _definicion)


# ==========================================
# RUC DE UNA AGENCIA DE ADUANAS (la agencia es un grupo; sus RUC son proveedores)
# ==========================================
def _agencia_y_proveedor(db: Session, id_agente: int, id_proveedor: int):
    agencia = db.get(models.CatAgente, id_agente)
    if not agencia:
        raise HTTPException(status_code=404, detail="Agencia no encontrada")
    proveedor = db.get(models.CatProveedor, id_proveedor)
    if not proveedor:
        raise HTTPException(status_code=404, detail="Proveedor no encontrado")
    return agencia, proveedor


@router.get("/agentes/{id_agente}/rucs", response_model=List[schemas.CatProveedor])
def listar_rucs_de_agencia(id_agente: int, db: Session = Depends(get_db), current_user: models.Usuario = Depends(get_current_user)):
    agencia = db.get(models.CatAgente, id_agente)
    if not agencia:
        raise HTTPException(status_code=404, detail="Agencia no encontrada")
    return agencia.proveedores


@router.put("/agentes/{id_agente}/rucs/{id_proveedor}", response_model=schemas.CatProveedor)
def agregar_ruc_a_agencia(id_agente: int, id_proveedor: int, db: Session = Depends(get_db),
                          current_user: models.Usuario = Depends(RoleChecker(ROLES_OPERATIVOS))):
    """Agrega un proveedor (su RUC) al grupo de la agencia. Un RUC pertenece a una sola agencia."""
    agencia, proveedor = _agencia_y_proveedor(db, id_agente, id_proveedor)
    if proveedor.id_agente not in (None, id_agente):
        otra = db.get(models.CatAgente, proveedor.id_agente)
        raise HTTPException(status_code=400, detail=(
            f"El RUC {proveedor.ruc or ''} («{proveedor.nombre}») ya pertenece a la agencia «{otra.nombre if otra else '?'}». "
            "Quítelo de esa agencia primero."))
    if not proveedor.ruc:
        raise HTTPException(status_code=400, detail=f"El proveedor «{proveedor.nombre}» no tiene RUC registrado.")
    proveedor.id_agente = agencia.id_agente
    db.commit()
    db.refresh(proveedor)
    return proveedor


@router.delete("/agentes/{id_agente}/rucs/{id_proveedor}", response_model=schemas.CatProveedor)
def quitar_ruc_de_agencia(id_agente: int, id_proveedor: int, db: Session = Depends(get_db),
                          current_user: models.Usuario = Depends(RoleChecker(ROLES_OPERATIVOS))):
    """Quita el RUC del grupo. El proveedor no se borra: sigue en Proveedores con sus gastos."""
    _, proveedor = _agencia_y_proveedor(db, id_agente, id_proveedor)
    if proveedor.id_agente != id_agente:
        raise HTTPException(status_code=400, detail="Ese RUC no pertenece a esta agencia.")
    proveedor.id_agente = None
    db.commit()
    db.refresh(proveedor)
    return proveedor

# ==========================================
# 8. TIPOS DE DOCUMENTO DE PAGO
# ==========================================
@router.get("/tipos-documento/", response_model=List[schemas.CatalogoDocumentoPago])
def listar_tipos_documento(mostrar_inactivos: bool = False, db: Session = Depends(get_db), current_user: models.Usuario = Depends(get_current_user)):
    query = db.query(models.CatalogoDocumentoPago)
    if not mostrar_inactivos:
        query = query.filter(models.CatalogoDocumentoPago.estado_registro == EstadoRegistro.ACTIVO)
    return query.order_by(models.CatalogoDocumentoPago.id_tipo_doc.asc()).all()

@router.post("/tipos-documento/", response_model=schemas.CatalogoDocumentoPago)
def crear_tipo_documento(tipo_doc: schemas.CatalogoDocumentoPagoCreate, db: Session = Depends(get_db), current_user: models.Usuario = Depends(RoleChecker(ROLES_CONFIG))):
    nuevo_tipo = models.CatalogoDocumentoPago(**tipo_doc.model_dump())
    db.add(nuevo_tipo)
    try:
        db.commit()
        db.refresh(nuevo_tipo)
        return nuevo_tipo
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="El nombre del documento ya existe.") from None

@router.put("/tipos-documento/{id}", response_model=schemas.CatalogoDocumentoPago)
def actualizar_tipo_documento(id: int, tipo_doc: schemas.CatalogoDocumentoPagoUpdate, db: Session = Depends(get_db), current_user: models.Usuario = Depends(RoleChecker(ROLES_CONFIG))):
    doc_bd = db.query(models.CatalogoDocumentoPago).filter(models.CatalogoDocumentoPago.id_tipo_doc == id).first()
    if not doc_bd:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    
    update_data = tipo_doc.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(doc_bd, key, value)
        
    try:
        db.commit()
        db.refresh(doc_bd)
        return doc_bd
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="El nombre del documento ya existe.") from None

@router.delete("/tipos-documento/{id}")
def eliminar_tipo_documento_logico(id: int, db: Session = Depends(get_db), current_user: models.Usuario = Depends(RoleChecker(ROLES_CONFIG))):
    doc_bd = db.query(models.CatalogoDocumentoPago).filter(models.CatalogoDocumentoPago.id_tipo_doc == id).first()
    if not doc_bd:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    
    doc_bd.estado_registro = EstadoRegistro.INACTIVO
    db.commit()
    return {"mensaje": "Documento desactivado lógicamente"}

@router.put("/tipos-documento/{id}/restaurar")
def restaurar_tipo_documento(id: int, db: Session = Depends(get_db), current_user: models.Usuario = Depends(RoleChecker(ROLES_CONFIG))):
    doc_bd = db.query(models.CatalogoDocumentoPago).filter(models.CatalogoDocumentoPago.id_tipo_doc == id).first()
    if not doc_bd:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    
    doc_bd.estado_registro = EstadoRegistro.ACTIVO
    db.commit()
    return {"mensaje": "Documento restaurado exitosamente"}

@router.delete("/tipos-documento/{id}/fisico")
def eliminar_tipo_documento_fisico(id: int, db: Session = Depends(get_db), current_user: models.Usuario = Depends(RoleChecker(ROLES_SOLO_ADMIN))):
    doc_bd = db.query(models.CatalogoDocumentoPago).filter(models.CatalogoDocumentoPago.id_tipo_doc == id).first()
    if not doc_bd:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    
    try:
        db.delete(doc_bd)
        db.commit()
        return {"mensaje": "Documento eliminado físicamente de la base de datos"}
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="No se puede eliminar el documento físicamente porque tiene gastos asociados.") from None


# ==========================================
# CARGA MASIVA POR EXCEL (Solo SuperAdmin)
# ==========================================

def _limpiar_valor(v):
    """Limpia valores de pandas: NaN → None, float entero → int → str para RUC."""
    if v is None:
        return None
    import pandas as pd
    try:
        if pd.isna(v):
            return None
    except (TypeError, ValueError):
        return v
    return v


def _mensaje_de_fila(error: Exception) -> str:
    """Solo se muestra el mensaje de errores propios (en español); de lo demás, un texto genérico."""
    if isinstance(error, (ValueError, HTTPException)) or type(error).__name__ in ("ValorInvalido", "ErrorDeNegocio"):
        return str(getattr(error, "detail", None) or error)
    return "datos no válidos para este catálogo."


LIMITE_BYTES_EXCEL = 5 * 1024 * 1024           # tamaño máximo del archivo subido
LIMITE_BYTES_DESCOMPRIMIDO = 50 * 1024 * 1024  # un .xlsx es un ZIP: se limita también lo que ocupa abierto
LIMITE_FILAS_EXCEL = 5000


def _leer_excel_seguro(archivo: UploadFile):
    """Lee el Excel subido con límites de tamaño, formato y filas. Devuelve un DataFrame."""
    import pandas as pd
    import zipfile

    nombre = (archivo.filename or "").lower()
    if not nombre.endswith(".xlsx"):
        raise HTTPException(status_code=400, detail="El archivo debe ser un Excel (.xlsx).")

    contenido = archivo.file.read(LIMITE_BYTES_EXCEL + 1)
    if len(contenido) > LIMITE_BYTES_EXCEL:
        raise HTTPException(status_code=413, detail="El archivo supera el máximo de 5 MB.")
    if not contenido.startswith(b"PK\x03\x04"):
        raise HTTPException(status_code=400, detail="El archivo no es un Excel (.xlsx) válido.")
    try:
        with zipfile.ZipFile(io.BytesIO(contenido)) as zip_xlsx:
            if sum(i.file_size for i in zip_xlsx.infolist()) > LIMITE_BYTES_DESCOMPRIMIDO:
                raise HTTPException(status_code=400, detail="El Excel es demasiado grande al abrirlo.")
    except zipfile.BadZipFile:
        raise HTTPException(status_code=400, detail="El archivo no es un Excel (.xlsx) válido.") from None
    try:
        df = pd.read_excel(io.BytesIO(contenido))
    except Exception:
        raise HTTPException(status_code=400, detail="No se pudo leer el Excel. Revise que no esté dañado ni protegido con contraseña.") from None
    if len(df) > LIMITE_FILAS_EXCEL:
        raise HTTPException(status_code=400, detail=f"El Excel tiene {len(df)} filas; el máximo es {LIMITE_FILAS_EXCEL}.")
    return df


@router.post("/admin/carga-masiva", tags=["Admin"])
def carga_masiva_excel(
    catalogo: str,
    archivo: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.Usuario = Depends(RoleChecker(ROLES_SOLO_ADMIN))
):
    """
    Carga masiva de catálogos desde Excel. Solo SuperAdmin (Rol 1).

    Parámetro 'catalogo': uno de
        roles | bancos | conceptos | proveedores | agentes | importadores | almacenes

    El archivo debe ser un .xlsx (máx. 5 MB y 5,000 filas) con las columnas correctas para cada catálogo.
    """
    import pandas as pd

    df = _leer_excel_seguro(archivo)

    # Limpiar NaN globalmente
    df = df.where(pd.notnull(df), None)

    # Renombrar columnas comunes a 'nombre'
    for alias in ALIAS_COLUMNA_NOMBRE:
        if alias in df.columns:
            df = df.rename(columns={alias: "nombre"})
            break

    insertados = 0
    errores = []

    if catalogo not in CONSTRUCTORES:
        raise HTTPException(status_code=400, detail=f"Catálogo inválido. Válidos: {', '.join(CONSTRUCTORES)}")

    for i, row in df.iterrows():
        fila_num = i + 2  # Excel es 1-indexado, fila 1 es cabecera
        try:
            fila = {k: _limpiar_valor(v) for k, v in row.to_dict().items()}
            obj = construir_registro(catalogo, fila)
            if obj is None:
                continue
            # Cada fila va en su propio punto de guardado: si una falla, se deshace SOLO esa fila.
            with db.begin_nested():
                db.add(obj)
                db.flush()  # detectar errores de integridad fila a fila
            insertados += 1

        except IntegrityError:
            nombre_val = row.get("nombre", f"Fila {fila_num}")
            errores.append(f"Fila {fila_num} '{nombre_val}': ya existe o viola una restricción única.")
        except Exception as e:
            errores.append(f"Fila {fila_num}: {_mensaje_de_fila(e)}")

    db.commit()

    return {
        "catalogo": catalogo,
        "total_filas": len(df),
        "insertados": insertados,
        "errores_count": len(errores),
        "errores_detalle": errores[:20]  # máximo 20 errores en la respuesta
    }
