# Sistema de Importaciones

Sistema interno que registra los **gastos de cada contenedor importado** y controla **si se pagaron**.

- **Logística** registra el contenedor (expediente), sus DAMs y los gastos de cada DAM (fletes, almacenaje,
  tributos, percepción, etc.).
- **Tesorería** registra los vouchers bancarios y paga los gastos con ellos, en dólares o soles, con tipo de cambio.
- El sistema calcula saldos, estados de pago y el estado aduanero de cada DAM (proforma, levante, OMC),
  y guarda una bitácora de quién hizo cada cambio.

No se conecta con SUNAT para declarar ni pagar: solo registra lo que se ve en el portal. La única consulta
externa es la del RUC (opcional, mediante ApiPeru).

## Tecnologías

| Parte | Tecnología |
|---|---|
| Backend (API) | Python 3.11+, FastAPI, SQLAlchemy 2, Pydantic 2 |
| Base de datos | PostgreSQL, migraciones con Alembic |
| Frontend | React 19, Vite, Tailwind |
| Pruebas | pytest, batería de seguridad contra PostgreSQL, Playwright (navegador) |

## Instalación

Requisitos: Python 3.11 o superior, Node.js 22 y PostgreSQL (la verificación automática usa Python 3.13 y PostgreSQL 16).

### 1. Backend

```bash
python -m venv .venv
source .venv/bin/activate          # en Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # y completar DATABASE_URL y SECRET_KEY
```

Cree en PostgreSQL una base vacía (por ejemplo `importaciones`) y prepare su estructura:

```bash
python scripts/init_db.py          # SOLO para una base nueva y vacía
```

Para **actualizar** una base que ya está en uso (después de bajar cambios del repositorio):

```bash
alembic upgrade head
```

Inicie la API (queda en http://localhost:8000):

```bash
uvicorn main:app --reload
```

### 2. Frontend

```bash
cd frontend
npm ci
npm run dev                        # http://localhost:5173 (también desde otras PCs de la red)
```

El frontend llama a la API por `/api`, que Vite reenvía al puerto 8000 (`frontend/vite.config.js`).

### 3. Primer uso

1. Abra http://localhost:5173/setup y cree el usuario administrador (solo funciona mientras no exista ningún
   usuario). Alternativa por consola: `python scripts/seed_inicial.py` con `ADMIN_PASSWORD` en el `.env`.
2. Opcional: cargue los catálogos de ejemplo (bancos, conceptos, agentes, importadores) desde `plantillas/`,
   desde el Panel de Administración o con `python scripts/cargar_plantillas.py`.
3. Cree los usuarios de Logística, Tesorería y Auditoría en la pantalla **Usuarios** (ícono de persona con
   engranaje, solo para el Administrador). Ahí también se cambia el rol o el correo, se desactiva una cuenta y se
   restablece una contraseña. Cada usuario cambia la suya con el botón de la llave (abajo a la izquierda).
   Alternativa por consola: `python scripts/crear_usuario.py --usuario mperez --correo mperez@empresa.com --rol logistica`.

   Desactivar una cuenta o cambiar su contraseña cierra sus sesiones abiertas en su siguiente acción;
   un cambio de rol también rige desde su siguiente acción. El sistema no permite que el Administrador se quite
   el acceso a sí mismo ni que quede sin ningún Administrador activo.

## Roles

| Rol | Puede |
|---|---|
| Administrador | Todo, incluida la gestión de usuarios y el desbloqueo de expedientes cerrados |
| Logística | Expedientes, DAMs, gastos y catálogos operativos |
| Tesorería | Vouchers, pagos, tipo de cambio y observaciones de los gastos |
| Auditoría | Solo lectura: reportes, bitácora y papelera |

## Scripts útiles (`scripts/`)

| Script | Para qué |
|---|---|
| `init_db.py` | Crea la estructura en una base **vacía** y la marca en la última migración |
| `seed_inicial.py` | Crea los roles y el administrador sin pasar por `/setup` |
| `crear_usuario.py` | Crea un usuario (Logística, Tesorería, Auditoría u otro Administrador) |
| `cargar_plantillas.py` | Carga los catálogos de `plantillas/*.xlsx` mediante la API (con sus validaciones) |
| `verificar_valores.py` | Diagnóstico de **solo lectura**: valores fuera de catálogo y RUC, DAM o comprobantes con formato antiguo |
| `reset_database.sql` | Borra **todos** los datos (deja la estructura). Úselo con mucho cuidado |
| `preparar_base_e2e.py` | Prepara la base de las pruebas en navegador (la usan las pruebas, no es para uso diario) |

## Respaldos (Windows)

El respaldo diario lo hace `scripts/respaldo_automatico.ps1` (solo lee la base; guarda un `.dump` con fecha y hora,
lo verifica y borra los de más de 30 días, pero siempre conserva los 7 más recientes). Se programa una sola vez, en PowerShell **como Administrador**:

```powershell
.\scripts\programar_respaldo.ps1            # todos los días a las 21:00; guarda en C:\respaldos_importaciones\automaticos
Start-ScheduledTask -TaskName 'Respaldo importaciones'   # prueba inmediata
```

- Opciones: `-Hora 13:30`, `-Dias 60`, `-Carpeta D:\respaldos`, `-CopiarA E:\copia_respaldos` (copia verificada en otro disco, USB o carpeta de red), `-CarpetaPostgres 'C:\Program Files\PostgreSQL\18\bin'`.
- Registro: `respaldo.log` dentro de la carpeta de respaldos. Si falla, la tarea queda marcada como fallida en el Programador de tareas.
- La carpeta de respaldos queda con acceso solo para SYSTEM y Administradores (los respaldos contienen todos los datos del negocio).
- Use `-CopiarA` o copie de vez en cuando esa carpeta a OTRO disco o a la nube: un respaldo en la misma PC no protege si se daña la PC.
- **Probar que un respaldo sirve** (no toca la base real; crea una base nueva):
  `.\scripts\restaurar_respaldo.ps1 -Archivo <ruta.dump> -BaseDestino importaciones_restaurada`

## Verificación (antes de subir cambios)

Backend, desde la raíz:

```bash
pip install -r requirements-dev.txt
ruff check .
pytest
```

Frontend, desde `frontend/`:

```bash
npm run lint:ci
npm test
npm run build
```

Con `TEST_DATABASE_URL` (y `E2E_DATABASE_URL` para `npm run e2e`) se corren también las pruebas contra
PostgreSQL y en navegador. **Esas bases deben ser desechables y su nombre debe contener "test":
las pruebas borran todo su contenido.** GitHub Actions corre todo en cada subida.

## Despliegue en producción (oficina, sin Vite dev)

Para usar el sistema en oficina sin abrir el servidor de desarrollo de Vite (`npm run dev`), instale
[Caddy](https://caddyserver.com/) una sola vez (`winget install CaddyServer.Caddy`) y ejecute desde la raíz:

```powershell
.\scripts\iniciar_produccion.ps1 -Recompilar
```

El script compila `frontend/dist` apuntando a `/api`, levanta `uvicorn` en `127.0.0.1:8000` y sirve la aplicación
desde `Caddyfile` (por defecto en `:8080`, con compresión y cabeceras CSP). Para HTTPS local/LAN, pase
`-Direccion "https://erp.oficina.local"` y active `COOKIE_SECURE=true` en `.env`.

### Diagnóstico y registros de error

- **Archivo de errores:** `logs/erp.log` (rotación diaria automática; conserva 30 días). Cada error interno muestra un código de referencia y cada petición lleva su `X-Request-ID` en la misma línea del log.
- **Chequeo de salud:** `GET /health` comprueba la conexión a PostgreSQL, latencia y revisión de Alembic activa.
- **Cuadre financiero (solo lectura):** `python scripts/verificar_cuadre.py` verifica que el saldo de cada voucher y el estado de cada gasto cuadren con sus pagos activos.

## Para quien continúe el desarrollo

Lea primero [`AGENTS.md`](AGENTS.md): explica la estructura del código, las reglas obligatorias (valores fijos,
dinero con `Decimal`, migraciones, validaciones), el estado del plan de mejora y las decisiones de negocio vigentes.
