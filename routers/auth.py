from fastapi import APIRouter, Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from sqlalchemy import text
from pydantic import BaseModel
from typing import Optional
import secrets
import datetime
import json
import jwt
from jwt.exceptions import InvalidTokenError

import models
from constantes import AccionAuditoria, DATOS_ROLES_INICIALES, Rol
from schemas import Username, PasswordSegura, Email
from services.audit import registrar_auditoria_sync
from services.errores import error_interno
from fastapi.responses import JSONResponse
from security import (
    verify_password, create_access_token, get_password_hash, COOKIE_SESION, COOKIE_SECURE, ACCESS_TOKEN_EXPIRE_MINUTES,
    SECRET_KEY, ALGORITHM, MAX_INTENTOS_FALLIDOS, MINUTOS_DE_BLOQUEO,
)
from dependencies import get_db, limiter, get_current_user, oauth2_scheme

router = APIRouter(tags=["Auth"])

# Identificador arbitrario del bloqueo consultivo de PostgreSQL para /setup/init
LOCK_SETUP_INIT = 7_310_001

# Hash bcrypt de una clave aleatoria descartable: se usa para igualar tiempos cuando el usuario no existe
HASH_SENUELO = get_password_hash(secrets.token_urlsafe(32))

# --- ENDPOINT DE VERIFICACIÓN DEL ESTADO DEL SISTEMA ---
@router.get("/setup/status", tags=["Setup"])
def verificar_estado_setup(db: Session = Depends(get_db)):
    """
    Endpoint público. Devuelve si el sistema ya fue inicializado.
    El frontend lo consulta al cargar para decidir si mostrar
    la pantalla de Login o la pantalla de Configuración Inicial.
    """
    tiene_usuarios = db.query(models.Usuario).first() is not None
    return {"inicializado": tiene_usuarios}


# --- ESQUEMA PARA LA SOLICITUD DE SETUP ---
class SetupInicialRequest(BaseModel):
    username: Username
    password: PasswordSegura
    email: Email
    nombre_empresa: Optional[str] = "Mi Empresa"


# --- ENDPOINT DE INICIALIZACIÓN (solo funciona si la BD está vacía) ---
@router.post("/setup/init", tags=["Setup"])
def inicializar_sistema(payload: SetupInicialRequest, db: Session = Depends(get_db)):
    """
    Endpoint público que crea el usuario SuperAdmin y los roles base.
    Se AUTOBLOQUEA en cuanto existe al menos 1 usuario en la BD.
    No requiere autenticación.
    """
    # Exclusión mutua: si llegan dos inicializaciones al mismo tiempo, la segunda espera a que la primera
    # termine y entonces ve que ya hay usuarios (evita crear dos SuperAdmin por condición de carrera).
    # El bloqueo consultivo se libera solo al terminar la transacción.
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:clave)"), {"clave": LOCK_SETUP_INIT})

    # VERIFICACIÓN DE SEGURIDAD: Si ya hay usuarios, este endpoint está cerrado
    if db.query(models.Usuario).first():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="El sistema ya está inicializado. Este endpoint está deshabilitado."
        )

    try:
        # 1. Crear los 4 roles del sistema
        for datos_rol in DATOS_ROLES_INICIALES:
            if not db.query(models.CatRol).filter(models.CatRol.id_rol == datos_rol["id_rol"]).first():
                db.add(models.CatRol(**datos_rol))
        db.flush()

        # 2. Crear el usuario SuperAdmin
        admin = models.Usuario(
            id_rol=Rol.SUPERADMIN,
            username=payload.username.strip(),
            email=payload.email.strip(),
            hashed_password=get_password_hash(payload.password),
            is_active=True
        )
        db.add(admin)
        db.commit()

        return {
            "ok": True,
            "mensaje": f"Sistema inicializado correctamente. Usuario '{payload.username}' creado como SuperAdmin."
        }

    except Exception as e:
        db.rollback()
        raise error_interno("Error durante la inicializacion", e, 500) from e


def _registrar_login_fallido(
    db: Session,
    request: Request,
    username: str,
    motivo: str,
    id_usuario: Optional[int] = None,
    bloqueado: bool = False,
):
    """Guarda el intento fallido de acceso en la bitácora (nunca guarda la contraseña digitada)."""
    ip = request.client.host if request.client else "IP Desconocida"
    detalles = {"username": (username or "").strip()[:80], "motivo": motivo}
    if bloqueado:
        detalles["bloqueado"] = True
    registrar_auditoria_sync(
        db=db,
        id_usuario=id_usuario,
        endpoint=f"{request.method} {request.url.path}",
        accion=AccionAuditoria.LOGIN_FALLIDO,
        detalles=json.dumps(detalles, ensure_ascii=False),
        ip_address=ip,
    )


@router.post("/login")
@limiter.limit("5/minute")
def login(request: Request, form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    # 1. Buscar al usuario por username
    # La fila del usuario se bloquea durante todo el intento: dos contraseñas erróneas simultáneas no pueden
    # leer el mismo contador y pisarse (así el bloqueo cuenta todos los intentos, incluso en ráfaga).
    user = db.query(models.Usuario).filter(models.Usuario.username == form_data.username).with_for_update().first()

    ahora = datetime.datetime.utcnow()
    if user and user.bloqueado_hasta and user.bloqueado_hasta > ahora:
        minutos = int((user.bloqueado_hasta - ahora).total_seconds() // 60) + 1
        _registrar_login_fallido(
            db, request, form_data.username, "Cuenta bloqueada temporalmente",
            id_usuario=user.id_usuario, bloqueado=True,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Cuenta bloqueada temporalmente por demasiados intentos. Intente de nuevo en {minutos} minuto(s).",
        )

    # 2. Verificar existencia y contraseña.
    # Si el usuario no existe se verifica igual contra un hash señuelo: así el tiempo de respuesta
    # es el mismo y no se puede averiguar qué usuarios existen midiendo la latencia.
    hash_a_verificar = user.hashed_password if user else HASH_SENUELO
    password_ok = verify_password(form_data.password, hash_a_verificar)
    if not user or not password_ok:
        bloqueo_aplicado = False
        if user:
            user.intentos_fallidos = (user.intentos_fallidos or 0) + 1
            if user.intentos_fallidos >= MAX_INTENTOS_FALLIDOS:
                user.bloqueado_hasta = ahora + datetime.timedelta(minutes=MINUTOS_DE_BLOQUEO)
                user.intentos_fallidos = 0
                bloqueo_aplicado = True
            motivo = "Cuenta bloqueada por demasiados intentos fallidos" if bloqueo_aplicado else "Contraseña incorrecta"
            _registrar_login_fallido(
                db, request, user.username, motivo, id_usuario=user.id_usuario, bloqueado=bloqueo_aplicado,
            )
        else:
            _registrar_login_fallido(db, request, form_data.username, "Usuario no registrado")
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Username o contraseña incorrectos",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if user.intentos_fallidos or user.bloqueado_hasta:
        user.intentos_fallidos, user.bloqueado_hasta = 0, None
        db.commit()

    # 3. Verificar si está activo
    if not user.is_active:
        _registrar_login_fallido(db, request, user.username, "Usuario inactivo", id_usuario=user.id_usuario)
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario inactivo")
        
    # 4. Crear Payload y generar Access Token
    access_token = create_access_token(
        data={"sub": user.username, "id_rol": user.id_rol, "id_usuario": user.id_usuario}
    )

    # Modo script/API (ej. scripts/cargar_plantillas.py): el token se entrega en el cuerpo para usarlo como Bearer.
    if request.headers.get("X-Auth-Mode", "").lower() == "bearer":
        return {"access_token": access_token, "token_type": "bearer"}

    # Modo navegador: el token va SOLO en una cookie httpOnly (JavaScript no puede leerla).
    # El cuerpo devuelve únicamente datos de presentación del usuario (sin secretos).
    respuesta = JSONResponse({"token_type": "cookie", "usuario": datos_publicos_usuario(user)})
    respuesta.set_cookie(
        key=COOKIE_SESION,
        value=access_token,
        max_age=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="strict",
        path="/",
    )
    return respuesta


def datos_publicos_usuario(user: models.Usuario) -> dict:
    return {"id_usuario": user.id_usuario, "username": user.username, "email": user.email, "id_rol": user.id_rol}


@router.get("/me")
def usuario_actual(current_user: models.Usuario = Depends(get_current_user)):
    """Valida la sesión vigente y devuelve los datos de presentación del usuario."""
    return datos_publicos_usuario(current_user)


@router.post("/logout")
def logout(request: Request, bearer: Optional[str] = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    """Cierra la sesión: revoca el token (deja de valer aunque alguien lo haya copiado) y borra la cookie."""
    token = bearer or request.cookies.get(COOKIE_SESION)
    if token:
        try:
            carga = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM], options={"require": ["exp"]})
            if carga.get("jti"):
                db.merge(models.SesionRevocada(
                    jti=carga["jti"],
                    expira_en=datetime.datetime.fromtimestamp(carga["exp"], datetime.timezone.utc).replace(tzinfo=None),
                ))
            # Limpieza: los tokens ya vencidos no necesitan seguir en la lista
            db.query(models.SesionRevocada).filter(models.SesionRevocada.expira_en < datetime.datetime.utcnow()).delete()
            db.commit()
        except InvalidTokenError:
            pass  # token vencido o inválido: no hay nada que revocar, igual se borra la cookie
    respuesta = JSONResponse({"ok": True})
    respuesta.delete_cookie(COOKIE_SESION, path="/", httponly=True, secure=COOKIE_SECURE, samesite="strict")
    return respuesta
