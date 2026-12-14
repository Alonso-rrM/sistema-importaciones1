# Contexto para asistentes de IA (y para cualquier persona que retome el proyecto)

> Lee este archivo completo antes de analizar o modificar el código. La instalación y el uso están en `README.md`.
> Se actualiza al cerrar cada fase del plan de mejora. Si algo aquí contradice al código, manda el código
> y hay que corregir este archivo.

## 1. Qué es el sistema

Sistema interno de importaciones. Registra los **gastos de cada contenedor** y controla **si se pagaron**.
No se conecta con SUNAT: solo registra lo que la usuaria ve en el portal.

Estructura del negocio: `Contenedor (maestro) -> DAM -> Gasto -> Pagos`. Los pagos salen de vouchers bancarios.
Un gasto puede estar en dólares y pagarse en soles (o al revés) con tipo de cambio.

## 2. Tecnologías y estructura

| Capa | Tecnología | Dónde |
|---|---|---|
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2, Pydantic 2 | `main.py`, `routers/`, `services/`, `domain/` |
| Base de datos | PostgreSQL, migraciones con Alembic | `models.py`, `alembic/versions/` |
| Frontend | React 19, Vite, Tailwind, Axios | `frontend/src/` |
| Pruebas | pytest + batería de seguridad contra PostgreSQL | `tests/` |

Archivos clave:

- `constantes.py` y `frontend/src/constants/index.js`: valores fijos (roles, estados, monedas...). Son espejo uno del otro.
- `services/state_machine.py`: máquina de estados. `decidir_estado_dam` es la regla pura de las transiciones
  automáticas de la DAM (con su tabla documentada); `evaluar_gatillos_gastos_dam` solo la aplica.
- `services/pagos.py`: registrar y anular pagos, partidos en pasos. Las rutas de `routers/finanzas.py` solo delegan.
- `domain/`: reglas puras, sin base de datos: amortización de pagos (`finanzas.py`), sugerencia de clase
  aduanera (`conceptos.py`), abreviación de razón social (`razon_social.py`) y validación de lo que se digita
  (`validaciones.py`: RUC con dígito verificador, N° de DAM, comprobantes; lanza `ValorInvalido`).
- `services/mensajes_validacion.py`: traduce los errores 422 de Pydantic a español con el nombre del campo en pantalla.
- `routers/catalogo_generico.py`: las seis rutas estándar de un catálogo. Bancos, agentes, proveedores,
  almacenes, importadores y conceptos se DECLARAN en `routers/catalogos.py`.
- `services/carga_masiva.py`: constructoras por catálogo para la carga desde Excel (patrón Factory).
- `services/audit_trail.py` REGISTRA los cambios; `services/bitacora_legible.py` los TRADUCE a lenguaje de negocio.
- `services/sunat.py`: cliente de la consulta de RUC (ApiPeru). `routers/integraciones.py` solo lo expone.
- `routers/operaciones.py`: contenedores y DAMs. `routers/finanzas.py`: gastos, vouchers, pagos y tipo de cambio.
- `main.py`: solo arma la aplicación (configuración, middleware y routers).
- `scripts/verificar_valores.py`: diagnóstico de SOLO LECTURA de valores fuera de catálogo en la base y,
  como informe aparte, de RUC, N° de DAM y comprobantes guardados que no cumplen las reglas de validación.
- `tests/casos_validacion.json`: casos de validación que comparten el backend (pytest) y el frontend (`npm test`).
- `scripts/`: `init_db.py` (base nueva), `seed_inicial.py` (roles y administrador), `crear_usuario.py`,
  `cargar_plantillas.py` (catálogos de `plantillas/*.xlsx` por la carga masiva de la API), `verificar_valores.py`,
  `reset_database.sql` (borra todos los datos) y `preparar_base_e2e.py` (solo pruebas).
- Respaldos (Windows): `scripts/respaldo_automatico.ps1` (pg_dump diario verificado, rotación), `programar_respaldo.ps1`
  (tarea programada, como Administrador) y `restaurar_respaldo.ps1` (solo a una base NUEVA). Ver README, sección Respaldos.
- `.env.example`: todas las variables de entorno con su explicación. Si agregas una variable, documéntala ahí.
- `constantes.DATOS_ROLES_INICIALES`: nombre y descripción de los roles; lo usan `/setup` y `seed_inicial.py`.
- Usuarios: `routers/usuarios.py` (listar, crear, modificar rol/correo/activo, restablecer contraseña y
  `PUT /usuarios/me/clave` para la propia) con las reglas de `domain/usuarios.py` (el Administrador no se quita
  el acceso; siempre queda uno activo). Pantalla: `frontend/src/pages/Usuarios.jsx`.
- Agencias de aduana: `CatAgente` es un GRUPO (sin RUC propio); sus RUC son proveedores
  (`CatProveedor.id_agente`). Rutas `/agentes/{id}/rucs` (ver, agregar, quitar) en `routers/catalogos.py`;
  panel `frontend/src/pages/agentes/RucsDeLaAgencia.jsx`. `utils/proveedores.js` ordena primero los RUC de la
  agencia del expediente al registrar un gasto.
- Sesiones: el token lleva `iat`; `dependencies.get_current_user` rechaza los emitidos antes de
  `Usuario.clave_cambiada_en` (cambiar una contraseña cierra las sesiones anteriores; «Salir» revoca el token, regla 25). El usuario, su rol y si
  está activo se leen de la base en cada petición: desactivar o cambiar el rol rige de inmediato.

Frontend (`frontend/src/`):

- Cada pantalla grande solo COMPONE; sus partes viven en una carpeta con su nombre:
  `pages/dams/`, `pages/gastos/`, `pages/logistica/`, `pages/pagos/`, `pages/reportes/`, `pages/vouchers/`, `pages/conceptos/`.
- `hooks/useConsulta.js`: carga de listas/detalles puntuales con cancelación `AbortController` y descarte de respuestas tardías; `hooks/useCatalogosCompartidos.js` + `services/queryClient.js` (`@tanstack/react-query` v5): caché compartido en memoria para los 7 catálogos de referencia con invalidación automática al crear/editar.
- `context/AuthContext.jsx` (`useAuth`) + `components/RutaProtegida.jsx`: estado reactivo de sesión (`/me`) y guardias RBAC por ruta.
- `context/interaccion.js` (`useInteraccion`): `avisar`, `confirmar` y `pedirDatos`, diálogos propios
  (`components/ProveedorInteraccion.jsx`). `mensajeDeError(error)` traduce el error del backend.
- `components/catalogo/PantallaCatalogo.jsx` + `pages/catalogos/definiciones.js`: los siete catálogos
  (bancos, almacenes, agentes, importadores, proveedores, comprobantes, conceptos) son una DEFINICIÓN, no una pantalla copiada.
- `components/ModalBase.jsx`: portal compartido con apilamiento automático de `z-index` y pila global de `Escape` (evita colisiones entre modales y diálogos `[data-dialogo]`). `components/ModalAnularPago.jsx`: única forma de anular/reversar un pago; exporta `LARGO_MINIMO_MOTIVO`. `utils/reversion.js` avisa si la anulación le quitó el levante a una DAM.
- `components/SelectBuscable.jsx`: wrapper de `react-select` (`unstyled` + `menuPortalTarget={document.body}` + `menuPlacement="auto"`, `acento="teal"|"morado"`) para evitar recortes en drawers y conflictos con el modo claro.
- `components/InputNumero.jsx`: entrada numérica que bloquea rueda del mouse y teclas `e`/`+`/`-` para evitar cambios accidentales de montos.
- `components/InputFecha.jsx`: selector de fecha personalizado con calendario en portal (español, selector limpio de mes/año, escritura `dd/mm/aaaa` o `aaaa-mm-dd`, sin recortes y con cierre aislado con `Escape`).
- `utils/fechas.js`: helpers de fecha en zona horaria local (`fechaLocalISO`, `hoyLocalISO`, `parsearFechaUtc`, `formatearFechaHoraLocal`, `formatearFechaLocal`).
- `utils/validaciones.js`: copia de `domain/validaciones.py` para avisar antes de enviar (`validarRuc`,
  `validarNumeroDam`, `validarComprobante`, `validarCda`, `validarDocumentoGasto`, `validarMonto`, `validarUsuario`,
  `validarCorreo`, `validarClave`); devuelven `{ valor, error }`. `utils/confirmarCda.js`: aviso si el C.D.A. no es de la DAM.
- `frontend/e2e/`: pruebas en navegador con Playwright (ver su `README.md`).

## 3. Ramas

- `main` es la versión oficial: desde el Pull Request nº 1 contiene todo el plan de mejora (fases 0 a 6) y lo posterior.
- Los cambios nuevos se hacen en una rama aparte y se unen a `main` con un Pull Request que debe pasar el CI.
- Antes de trabajar: `git fetch origin` y `git checkout main && git pull`.
- Las bases ya instaladas necesitan `alembic upgrade head` después de actualizar el código (haga antes un respaldo).

## 4. Reglas obligatorias al modificar código

1. **Nunca escribas a mano un valor fijo.** Usa `constantes.py` (`EstadoPago.PAGADO`, `Rol.SUPERADMIN`,
   `Moneda.USD`...) y en el frontend `src/constants` (`ESTADO_PAGO.PAGADO`, `ROL.SUPERADMIN`...).
   Hay pruebas y una regla de ESLint que rechazan los textos y números de rol escritos a mano.
2. **Si agregas o cambias un valor fijo, hazlo en los DOS archivos** de constantes y en
   `tests/test_constantes.py`. Una prueba verifica que coincidan.
3. **Todo cambio de esquema va con migración de Alembic** (`alembic/versions/`). `alembic check` debe quedar limpio.
4. **El dinero siempre con `Decimal`**, nunca `float`, y redondeo `ROUND_HALF_UP` (`domain/finanzas.py`).
5. **Antes de dar algo por terminado, corre las verificaciones** (sección 6). Deben pasar todas.
6. No actives restricciones `CHECK` ni validación estricta sobre campos existentes sin antes correr
   `scripts/verificar_valores.py` contra la base real (puede haber registros antiguos con otros valores).
7. La clase de un concepto (tributo, percepción, OMC) se lee del campo `clase_aduanera`.
   **No clasifiques conceptos buscando palabras en su nombre.**
8. Mensajes de commit en español, claros, uno por cambio lógico.
9. **Lo pagado de un gasto se calcula SOLO con `domain/finanzas.py`** (`amortizacion_de_pago`, `total_amortizado`):
   cada pago se convierte y redondea por separado. No escribas otra fórmula de conversión de pagos.
10. Los servicios informan reglas incumplidas con `ErrorDeNegocio` (`services/errores.py`), no con
    `HTTPException`. `main.py` la convierte en la respuesta HTTP.
11. Un catálogo nuevo con las rutas estándar se agrega declarando un `DefinicionCatalogo`; no copies rutas.
    En el frontend, su pantalla es una definición más en `pages/catalogos/definiciones.js`.
12. Frontend: los datos se cargan con `useConsulta`, no con `useEffect` + `setState`. Los avisos y confirmaciones
    van con `useInteraccion()`; `alert`/`confirm`/`prompt` del navegador están prohibidos (regla `no-alert`).
13. Frontend: las reglas del compilador de React son ERROR y `npm run lint:ci` no admite advertencias.
    Nada de `eslint-disable` para callarlas: se arregla el componente (estado derivado, `key` para reiniciar,
    `useEffectEvent` para manejadores dentro de efectos, modales que se montan solo cuando están abiertos).
14. Frontend: los montos se envían al backend como TEXTO (el backend los lee como `Decimal`), nunca con `parseFloat`.
15. Si cambias una pantalla, corre las pruebas e2e (sección 6) y agrega una para el flujo nuevo.
16. Lo que digita la usuaria se valida con `domain/validaciones.py` (backend) y `utils/validaciones.js` (pantallas).
    Si cambias una regla, cámbiala en los DOS y agrega su caso a `tests/casos_validacion.json`.
17. Una validación nueva sobre un dato que ya existe se aplica solo cuando el dato se escribe o CAMBIA: un registro
    antiguo debe poder verse y editarse sin tocar ese dato (ver `_ruc_peruano_cambio` en `routers/catalogos.py`).
18. Los errores de formato se informan con `ValorInvalido` (en `schemas.py` como tipo `Annotated`, o con
    `rechazar_si_invalido` de `services/errores.py` en las rutas). El mensaje se escribe en español, listo para la usuaria.
19. Toda relación padre→hijos de `models.py` lleva `passive_deletes="all"` (lo exige `tests/test_modelo_borrados.py`):
    así, borrar un registro en uso lo rechaza la base ("está en uso") en lugar de dejar sus hijos con la referencia
    en NULL (pasó con un proveedor borrado definitivamente: sus gastos quedaron sin proveedor).
20. Si falla la carga de una lista, la pantalla lo avisa con `avisoDeCarga` (`context/interaccion.js`); nunca
    mostrar una lista vacía en silencio.
21. Para editar, borrar o anular algo que mueve dinero se bloquea la fila con `bloquear_gasto_para_modificar` /
    `bloquear_voucher_para_modificar` (`services/pagos.py`). Orden fijo en todo el sistema: PRIMERO el gasto, DESPUÉS el voucher
    (así no hay interbloqueos). Las rutas que bloquean y esperan son `def`, no `async def` (no congelan a las demás usuarias).
22. Los duplicados los impide también la BASE: índices únicos parciales `uq_voucher_banco_operacion_activo` y
    `uq_gasto_documento_activo` (migración `a8c2f5d7e913`). La revisión previa de la aplicación da el aviso normal; si dos
    personas guardan a la vez, `_confirmar_cambios` (`routers/finanzas.py`) traduce el rechazo de la base al mismo aviso.
    Si cambias la regla de duplicados, cámbiala en el índice (modelo y migración) y en la revisión previa.
23. Lo que sube la usuaria se acota: la carga masiva (`_leer_excel_seguro` en `routers/catalogos.py`) solo admite `.xlsx` de
    hasta 5 MB y 5,000 filas y no muestra errores internos. Un pago no puede llevar fecha futura. `main.py` pone cabeceras
    de seguridad y `Cache-Control: no-store` a la API (la CSP y HTTPS van en el servidor web). El frontend envuelve cada
    pantalla en `components/LimiteDeErrores.jsx` para que un fallo de dibujo no deje la página en blanco.

24. Rendimiento: cada pantalla hace un número FIJO de consultas (no una por fila): al listar, cargar las relaciones con
    `joinedload`/`selectinload`. Toda clave foránea que se filtra lleva índice (modelo y migración). En el frontend, cada
    página se carga con `lazy()` en `src/pantallas.js`, que además las descarga en segundo plano tras entrar (`precargarPantallas`);
    el aviso «Cargando...» solo aparece si una pantalla tarda más de 300 ms.
25. Sesiones: cada token lleva `jti`; `POST /logout` lo guarda en `sesiones_revocadas` y deja de valer al instante.
    5 contraseñas erróneas seguidas bloquean la cuenta 15 minutos (`routers/auth.py`, con la fila del usuario bloqueada para contar también las ráfagas); el Administrador la desbloquea
    restableciendo la contraseña. `SECRET_KEY` debe tener 32+ caracteres (`security.py` avisa si es débil, sin impedir el arranque).
    Un error del proveedor de RUC se informa como 502 (un 401 haría creer que la sesión venció).
26. Dependencias: `requirements.txt` y `package-lock.json` se mantienen sin vulnerabilidades conocidas. El flujo
    `Dependencias` (`.github/workflows/dependencias.yml`) corre `pip-audit` y `npm audit` cada lunes; si falla, se actualiza
    la dependencia (`npm audit fix` o subir la versión fijada) y se corren todas las verificaciones. El CI también comprueba
    las migraciones (`alembic check` y bajar/subir la última).
27. Frontend: las consultas de listas que cambian con filtros o búsqueda pasan la `signal` que recibe `consultar`
    a axios (`api.get(url, { params, signal })`); así `useConsulta` cancela de verdad la petición anterior. El tipo de
    cambio y todo monto viaja como TEXTO, nunca `parseFloat` (regla 14; `parseFloat` solo para MOSTRAR).

## 5. Estado del plan de mejora

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Red de seguridad: pytest, ruff, ESLint, verificación automática en GitHub Actions | Hecha |
| 1 | Valores fijos en un solo lugar (`constantes.py` y `src/constants`) | Hecha |
| 2 | Clase aduanera del concepto en un campo (`clase_aduanera`), ya no por nombre | Hecha |
| 3 | Ordenar el backend: servicio de pagos, catálogos genéricos, `main.py` más delgado, bitácora y máquina de estados | Hecha |
| 4 | Ordenar el frontend: componentes y hooks comunes, diálogos propios, pruebas e2e | Hecha |
| 5 | Validación de lo que digita la usuaria (RUC, DAM, comprobantes, montos) | Hecha |
| 6 | Limpieza: README, `.env.example`, archivos sobrantes, roles iniciales unificados | Hecha |
| — | Registro del C.D.A. de SUNAT (ver sección 8) | Hecho (formato, normalización y aviso por DAM) |

Deuda conocida y aceptada por ahora:

- Restricciones `CHECK` en la base y validación estricta de `tipo_valor`, `canal_control`, `categoria`
  y `status_llegada`: pendientes hasta revisar la base real con `scripts/verificar_valores.py`.
- El campo RUC de la pantalla de Proveedores solo admite dígitos: un proveedor del exterior con identificación
  alfanumérica se registra desde el modal de creación rápida (que sí acepta letras) o sin RUC.
- `AdminPanel.jsx` sigue siendo un archivo largo (sin advertencias); se puede partir igual que los demás módulos cuando haya que tocarlo.
- Las bases ya instaladas conservan los nombres de rol con que nacieron (solo cambia el texto; el sistema compara
  el número). Se pueden renombrar desde la base si se desea uniformarlos con `DATOS_ROLES_INICIALES`.
- Los usuarios no se eliminan, se desactivan (conservan su historial en la bitácora).
- Funciones de consulta y reportes todavía largas (120-180 líneas): `listar_gastos` (finanzas),
  `obtener_datos_liquidacion_contenedor` y `kpi_gastos_maestro` (operaciones), `obtener_analytics_cockpit` y
  `exportar_sabana_liquidaciones` (reportes). Tienen poca cobertura de pruebas: antes de partirlas, agregar
  verificaciones de su salida.

### Auditoría externa (`auditoria_sistema.md`): dónde vamos

Se trabajó punto por punto en la rama `claude/exciting-einstein-sntfhn`; el Pull Request nº 3 ya está unido a `main` (`09df345`).
- Hecho: 1 cifras correctas (excel, estado de cuenta, avance, fecha final) · 2 integridad (bloqueos, índices únicos) ·
  3 protecciones rápidas (carga masiva acotada, fecha de pago, cabeceras, `LimiteDeErrores`) · 4 rendimiento (índices,
  carga diferida) · 5 sesiones (Salir revoca el token, bloqueo por intentos, cliente SUNAT) · 6 respaldos (ACL, rotación
  con mínimo, `-CopiarA`; probados en la PC de la casa: tarea programada, ACL, copia a carpeta local y restauración a una base nueva; falta probar `-CopiarA` con un disco externo real y la restauración con datos reales) · además, error de `key` duplicada en `Logistica.jsx`.
- Hecho también: 7 dependencias (pyjwt, starlette, python-multipart y 12 paquetes npm actualizados) y CI con migraciones y auditoría semanal.
- Hecho también: peticiones canceladas con `AbortController`, tipo de cambio de Reportes como texto, navegación más fluida (precarga y «Cargando...» tras 300 ms) y bloqueo de cuenta que cuenta también los intentos simultáneos.
- Hecho también: pagos multimoneda y tipo de cambio SUNAT con 3 decimales (PR nº 5, migración `e5b9c3d1a7f2`).
- Hecho también: intentos fallidos de login registrados en la bitácora (`LOGIN FALLIDO`), cierre de la ruta obsoleta `autorizar-levante` y bloqueo de inyección directa de `aforo_realizado`, cobertura de pruebas sobre reportes/liquidaciones/KPIs (`REP1`, `REP2`) y modularización de `Reportes.jsx`, `Vouchers.jsx` y `Dams.jsx`.
- Hecho también (`feat/endurecimiento-tecnologico`, migración `f6a1c8e3b904`): salida de `passlib` a `bcrypt` directo (`4.3.0`), observabilidad (`services/observabilidad.py`: `X-Request-ID`, `logs/erp.log` rotativo y `GET /health`), reglas `B`/`S` en `ruff` y `pytest-cov` en CI, invariantes financieras `CHECK` + índices GIN `pg_trgm` + `scripts/verificar_cuadre.py` + limpieza de `registro_idempotencia` (>7 días), y despliegue de producción con `Caddyfile` + `scripts/iniciar_produccion.ps1`.
- Hecho también (`feat/tesoreria-tc-y-lotes`): consulta automática del TC oficial SUNAT vía ApiPeru (`GET /sunat/tipo-cambio` en `services/sunat.py` + botón «Traer de SUNAT» en `EncabezadoPagos.jsx`), pago atómico por lote desde un mismo voucher (`POST /pagos/lote` en `services/pagos.py` + `PanelPagoLote.jsx`), fix del pipeline de carga en `routers/reportes.py` (`RETIRO PROGRAMADO`), adjuntos PDF/imagen en Gastos y Vouchers (`routers/adjuntos.py`, `services/adjuntos.py`, `SeccionAdjuntos.jsx`, migración `a2c4e6f8b103`), pruebas de componentes Frontend con Vitest + Testing Library (`frontend/src/test/componentes.test.jsx`), y restricciones `CHECK` categóricas en PostgreSQL (migración `b3d5f7a9c204`).
- Hecho también (`feat/reportes-gerenciales-y-alertas`): servicio `services/reportes.py` con Ranking & Exposición de Proveedores (`GET /reportes/ranking-proveedores` + Excel), Control de Gastos Operativos por Contenedor estrictamente SIN FOB ni Flete (`GET /reportes/gastos-operativos` + `% Operativo / CFR` + Excel), y Alertas Operativas (`GET /reportes/alertas-operativas`: riesgo de demurrage ≥7/15 días + deudas vencidas >30 días), con pestañas y vistas en `frontend/src/pages/reportes/`.
- Hecho también (`feat/saneamiento-frontend`): filtros exactos `id_gasto`/`id_dam`/`id_maestro` en `GET /gastos/`, `utils/fechas.js` (zona local), `SelectBuscable` (portal sin recortes), `InputNumero` (sin cambios por rueda/teclas `e+-`), `ModalBase` (pila de `Escape` y `z-index`), corrección de 403 al editar observaciones de gastos pagados/parciales y de flujos en Pagos/Vouchers/Logística/DAMs/Reportes/Adjuntos/Admin/Usuarios/Auditoría, saneamiento de `index.css` con paleta propia WCAG-AA para Modo Claro, `AuthContext` + `RutaProtegida` RBAC, y adopción de `@tanstack/react-query` v5 (`useCatalogosCompartidos.js`) con pruebas en `tests/test_gastos_filtros.py` y `frontend/src/test/nucleo.test.jsx`.
- Pendiente: activar `CHECK` en `cat_proveedores.categoria` tras normalizar el registro histórico `'EXTRANJERO'` (`verificar_valores.py`).
- La PC de la casa ya está al día (migración `d3f81a6b2c45`, `SECRET_KEY` y contraseña de PostgreSQL renovadas).
- Pendiente del lado de la usuaria: actualizar la PC del trabajo desde `main` (respaldo, migraciones
  `a8c2f5d7e913` y `d3f81a6b2c45`, cambiar `SECRET_KEY`, tarea de respaldo como Administrador); probar el respaldo con un disco externo y comparar una restauración con datos reales; prueba con las compañeras en Chrome.
- Regla de React aprendida: dos hermanos NUNCA comparten `key`, aunque sean de distinto tipo (usar `avance-${id}`, `relaciones-${id}`).

## 6. Cómo verificar

Backend (desde la raíz):

```bash
pip install -r requirements-dev.txt
ruff check .
pytest
```

Sin la variable `TEST_DATABASE_URL`, `pytest` corre las pruebas unitarias y omite las de PostgreSQL.
Con ella corre también la batería de seguridad. **Esa base debe ser desechable y su nombre debe contener
"test": la batería borra todo su contenido.** Para depurar, `CONSERVAR_BASE_PRUEBAS=1` deja los datos que generó.

Frontend (desde `frontend/`):

```bash
npm ci
npm run lint:ci
npm test
npm run build
```

Pruebas en navegador (desde `frontend/`, con una base PostgreSQL desechable cuyo nombre contenga "test"):

```bash
E2E_DATABASE_URL=postgresql://usuario:clave@localhost:5432/erp_e2e_test npm run e2e
```

GitHub Actions (`.github/workflows/ci.yml`) corre todo lo anterior en cada subida (trabajos backend, frontend y e2e).

## 7. Decisiones de negocio vigentes

- El tipo de valor de un contenedor es solo **DEFINITIVO** o **GARANTIZADO**. "PROVISIONAL" ya no existe:
  la migración `d5a92e7c1b38` convierte los registros antiguos a GARANTIZADO.
- Ajuste de céntimos ("ZD"): si tras un pago quedan USD/S/ 0.05 o menos por diferencias de cambio, el sistema
  crea un pago de ajuste y cierra el gasto. Si se anula el pago que lo originó, el ajuste también se anula.

- Los almacenes guardan su `ubicacion` (migración `e7b41c9a2f60`); antes la pantalla la pedía y se perdía.
- "+ Registrar Gasto" desde una DAM abre Gastos con esa DAM y su contenedor ya elegidos.
- Agencias de aduana (migración `b6d4e8f2a1c7`): una agencia es un grupo/marca que puede operar con varias
  empresas, cada una con su RUC. El RUC se registra UNA vez, en Proveedores, y la agencia solo lo agrupa;
  un RUC pertenece a un solo grupo. El expediente elige la agencia (grupo); el RUC exacto que cobró queda en
  cada factura (gasto). Al registrar un gasto, los RUC de la agencia del expediente aparecen primero.
- Cuentas de usuario: el nombre de usuario no se cambia (es su identidad en la bitácora); las cuentas se
  desactivan, no se borran. Las reglas de usuario, correo y contraseña están en `domain/validaciones.py`.
- Formatos (fase 5):
  - RUC: 11 dígitos, empieza con 10, 15, 16, 17 o 20 y su dígito verificador (módulo 11 de SUNAT) debe cuadrar.
    Obligatorio en importadores y agentes; opcional en proveedores peruanos; libre en proveedores del exterior.
  - N° de DAM: se guarda como `118-2026-10-000123` (aduana-año-régimen-número). Se acepta digitarlo con año de
    2 dígitos (`118-26-10-123`, como en el C.D.A.), sin ceros y con espacios, barras o puntos. Dos formas de
    escribir la misma DAM son la misma DAM (el candado de repetidos las reconoce).
  - N° de documento del gasto: concepto del Estado (tributo, percepción, OMC) -> C.D.A. (`118-26-10-535304-25-4-01`,
    ver sección 8); si no, proveedor nacional -> `SERIE-NÚMERO` con 8 dígitos (`F001-00000123`);
    del exterior o el Estado -> se guarda tal como se digita.
  - Tipo de comprobante de número libre (migración `c4a7d9e1f3b8`): `CatalogoDocumentoPago.exige_formato_comprobante`
    (por defecto sí). Si es falso (ej. `DOCUMENTO DE COBRANZA`, de las navieras: `LIMA261100260`), el número se guarda
    tal como se digita aunque el proveedor sea nacional. Un concepto del Estado sigue exigiendo C.D.A.
  - Fecha del gasto: se guarda `fecha_emision` (la impresa en el documento); `fecha_vencimiento` ya no existe
    (nadie la usaba). La antigüedad de la deuda (`TramoAntiguedad`: hasta 7 días, 8 a 30, más de 30) se cuenta desde
    la emisión o, si falta, desde el registro (`domain/finanzas.py`: `dias_de_antiguedad`, `tramo_de_antiguedad`);
    alimenta el filtro `antiguedad` de Gastos/Pagos, el semáforo de Reportes y la sábana de liquidaciones.
  - Montos: número con punto decimal, máximo 2 decimales; FOB y flete pueden ser 0.
  - Expediente: la fecha de arribo no puede ser anterior a la de embarque.

## 8. C.D.A. (Código de Documento Aduanero de SUNAT)

Confirmado por la usuaria:
- Etapas de la DAM: **proforma** = TRIBUTOS (ad valorem, IGV, IPM... todos en **un** C.D.A.) + PERCEPCIÓN de los
  tributos (su propio C.D.A.); **OMC** = OMC + PERCEPCIÓN OMC (cada una con su C.D.A.; la percepción OMC no
  siempre existe). Las facturas de proveedores no tienen C.D.A.
- Tesorería paga con el contenedor como referencia y el C.D.A. para saber exactamente qué documento paga.

Cómo está en el sistema:
- Un gasto cuyo concepto tiene clase aduanera TRIBUTO, PERCEPCION u OMC lleva en `numero_documento` su C.D.A.
  (`_numero_documento_del_gasto` en `routers/finanzas.py`). Se guarda como lo imprime SUNAT:
  `118-26-10-535304-25-4-01` (DAM con año de 2 dígitos y número de 6, más el sufijo); se acepta digitar el año
  con 4 dígitos o con espacios. Es opcional (puede registrarse el gasto antes de tener el C.D.A.).
- El candado anti-duplicados (proveedor + tipo de documento + número) impide registrar dos veces el mismo C.D.A.
- Las pantallas avisan (sin bloquear) si el C.D.A. no empieza con la DAM del gasto: la relación C.D.A. = DAM +
  sufijo se dedujo de los ejemplos vistos. Si aparece un C.D.A. real que no cumpla, revisar `normalizar_cda`.
- "PERCEPCION OMC" es de clase OMC (migración `a9e3b7c2d5f1`): la etapa OMC se da por pagada cuando están pagados
  todos sus gastos (la OMC sola, o la OMC y su percepción) y nunca afecta a la proforma.
- El proveedor SUNAT es de categoría `ESTADO_O_TRIBUTO` (se puede crear desde el modal rápido). El tipo de
  documento "C.D.A." del catálogo de comprobantes es informativo: la regla la decide la clase del concepto.
- Pagos muestra el documento (C.D.A.) en la bandeja, en el panel y en la confirmación previa al pago.
- El sistema guarda la DAM con año de 4 dígitos (`118-2026-10-535304`); `dam_del_cda` convierte un C.D.A. a esa forma.
