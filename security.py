import os
import uuid
import warnings
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt

from dotenv import load_dotenv

load_dotenv()

# Costo de bcrypt (12 rondas = mismo estándar que usaba passlib; 100% compatible con hashes $2b$ existentes)
BCRYPT_ROUNDS = 12
BCRYPT_MAX_BYTES = 72

# Constantes de Seguridad (Obligatorio desde variable de entorno)
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise ValueError("La variable de entorno SECRET_KEY no está configurada. Verifica tu archivo .env")

# Una clave corta, de ejemplo o adivinable permite falsificar sesiones. Se avisa (sin impedir el arranque, para no
# romper instalaciones que ya funcionan) hasta que se cambie por una larga y aleatoria.
if len(SECRET_KEY) < 32 or SECRET_KEY.startswith("cambie-esta-clave"):
    warnings.warn(
        "SECRET_KEY es débil (corta o de ejemplo). Cámbiela por 32+ caracteres aleatorios, "
        "por ejemplo: python -c \"import secrets; print(secrets.token_urlsafe(48))\"  (cerrará las sesiones abiertas).",
        stacklevel=1,
    )

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

# --- Sesión por cookie httpOnly ---
# El JWT viaja en una cookie que JavaScript NO puede leer (httpOnly): un XSS no puede robar la sesión.
COOKIE_SESION = "erp_session"
# Secure=True exige HTTPS. Actívelo (COOKIE_SECURE=true) cuando el sistema se sirva por HTTPS;
# en la red local por HTTP debe quedar en false o el navegador no guardará la cookie.
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").strip().lower() == "true"
# Encabezado que el frontend envía en cada petición. Un sitio externo no puede agregarlo sin pasar
# el control CORS, lo que bloquea ataques CSRF aunque el navegador adjunte la cookie.
CSRF_HEADER = "X-Requested-With"

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifica que la contraseña en texto plano coincida con el hash bcrypt de la BD."""
    if not plain_password or not hashed_password:
        return False
    password_bytes = plain_password.encode("utf-8")
    if len(password_bytes) > BCRYPT_MAX_BYTES:
        return False
    try:
        return bcrypt.checkpw(password_bytes, hashed_password.encode("utf-8"))
    except ValueError:
        return False

def get_password_hash(password: str) -> str:
    """Genera un hash bcrypt ($2b$) a partir de una contraseña en texto plano."""
    password_bytes = password.encode("utf-8")
    if len(password_bytes) > BCRYPT_MAX_BYTES:
        raise ValueError("La contraseña no puede superar los 72 bytes.")
    return bcrypt.hashpw(password_bytes, bcrypt.gensalt(rounds=BCRYPT_ROUNDS)).decode("utf-8")

def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    """Crea y firma el token JWT."""
    to_encode = data.copy()
    
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
        
    # iat: momento de emisión. Permite invalidar las sesiones anteriores a un cambio de contraseña.
    # jti: identificador de esta sesión; «Salir» lo revoca (tabla sesiones_revocadas).
    to_encode.update({"exp": expire, "iat": datetime.now(timezone.utc), "jti": uuid.uuid4().hex})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    
    return encoded_jwt


# Bloqueo temporal de la cuenta tras contraseñas erróneas seguidas
MAX_INTENTOS_FALLIDOS = 5
MINUTOS_DE_BLOQUEO = 15
