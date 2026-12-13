import os
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from slowapi.errors import RateLimitExceeded
from slowapi import _rate_limit_exceeded_handler

from fastapi.responses import JSONResponse
from security import COOKIE_SESION, COOKIE_SECURE, CSRF_HEADER
from dependencies import get_db, limiter
from services.errores import ErrorDeNegocio
from services.mensajes_validacion import traducir_errores
from services.observabilidad import (
    configurar_logging,
    normalizar_request_id,
    request_id_actual,
    verificar_salud,
)
from routers import adjuntos, auditoria, auth, catalogos, finanzas, integraciones, operaciones, reportes, usuarios

logger = configurar_logging()

# La documentación interactiva (/docs, /redoc, /openapi.json) expone el mapa completo de la API.
# Desactivada por defecto; para desarrollo, definir ENABLE_DOCS=true en el .env
_docs_habilitados = os.getenv("ENABLE_DOCS", "false").strip().lower() == "true"
app = FastAPI(
    title="API de Importaciones y Pagos",
    docs_url="/docs" if _docs_habilitados else None,
    redoc_url="/redoc" if _docs_habilitados else None,
    openapi_url="/openapi.json" if _docs_habilitados else None,
)

# Configuración Global de Rate Limiting (SlowAPI)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.exception_handler(ErrorDeNegocio)
async def responder_error_de_negocio(request: Request, exc: ErrorDeNegocio):
    """Reglas de negocio incumplidas en los servicios: misma respuesta que una HTTPException."""
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detalle})


@app.exception_handler(RequestValidationError)
async def responder_datos_invalidos(request: Request, exc: RequestValidationError):
    """Datos que no cumplen el formato: misma forma de respuesta (422), con mensajes en español."""
    return JSONResponse(status_code=422, content={"detail": traducir_errores(exc.errors())})


cors_env = os.getenv("CORS_ORIGINS")
origins = [o.strip() for o in cors_env.split(",") if o.strip()] if cors_env else ["http://localhost:5173", "http://127.0.0.1:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_METODOS_SEGUROS = {"GET", "HEAD", "OPTIONS"}


@app.middleware("http")
async def proteccion_csrf(request: Request, call_next):
    """
    Con sesión por cookie, el navegador adjunta la cookie automáticamente. Para que otro sitio no pueda
    disparar escrituras en nombre de la usuaria (CSRF), toda operación de escritura autenticada por
    cookie debe traer el header X-Requested-With, que un sitio ajeno no puede enviar sin pasar CORS.
    (Complementa SameSite=Strict de la cookie.)
    """
    if (
        request.method not in _METODOS_SEGUROS
        and COOKIE_SESION in request.cookies
        and not request.headers.get("authorization")
        and not request.headers.get(CSRF_HEADER)
    ):
        return JSONResponse(status_code=403, content={"detail": "Solicitud rechazada por protección CSRF."})
    return await call_next(request)


@app.middleware("http")
async def cabeceras_de_seguridad(request: Request, call_next):
    """
    Cabeceras de seguridad en toda respuesta de la API. Las respuestas con datos no se guardan en la caché
    del navegador (una PC compartida no debe poder reabrirlas). La política CSP y HTTPS se configuran en el
    servidor web que sirve la aplicación.
    """
    respuesta = await call_next(request)
    respuesta.headers.setdefault("X-Content-Type-Options", "nosniff")
    respuesta.headers.setdefault("X-Frame-Options", "DENY")
    respuesta.headers.setdefault("Referrer-Policy", "no-referrer")
    if not request.url.path.startswith(("/docs", "/redoc", "/openapi")):
        respuesta.headers.setdefault("Cache-Control", "no-store")
    if COOKIE_SECURE:
        respuesta.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
    return respuesta


@app.middleware("http")
async def trazabilidad_peticion(request: Request, call_next):
    """Asigna un X-Request-ID a cada petición, lo propaga al log (logs/erp.log) y lo devuelve en cabecera."""
    req_id = normalizar_request_id(request.headers.get("X-Request-ID"))
    token = request_id_actual.set(req_id)
    try:
        respuesta = await call_next(request)
    except Exception:
        logger.exception("Error no controlado en %s %s", request.method, request.url.path)
        raise
    finally:
        request_id_actual.reset(token)
    respuesta.headers["X-Request-ID"] = req_id
    return respuesta


# Inclusión de Routers Modulares (Arquitectura Limpia / Strangler Fig)
app.include_router(auth.router)
app.include_router(catalogos.router)
app.include_router(operaciones.router)
app.include_router(finanzas.router)
app.include_router(reportes.router)
app.include_router(usuarios.router)
app.include_router(integraciones.router)
app.include_router(auditoria.router)
app.include_router(adjuntos.router)

@app.get("/")
def ruta_principal():
    return {"mensaje": "¡Servidor de Importaciones funcionando al 100%!"}


@app.get("/health", tags=["Sistema"])
def estado_del_sistema(db: Session = Depends(get_db)):
    """Chequeo de salud del servidor y PostgreSQL (sin exponer credenciales)."""
    try:
        return verificar_salud(db)
    except Exception:
        logger.exception("Fallo en verificación /health contra la base de datos")
        return JSONResponse(status_code=503, content={"estado": "error", "base_de_datos": "no_disponible"})
