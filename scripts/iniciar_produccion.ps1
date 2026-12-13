<#
.SYNOPSIS
  Arranca el sistema de importaciones en MODO PRODUCCIÓN (frontend compilado + uvicorn + Caddy).
  No usa Vite dev (`npm run dev`).

.DESCRIPTION
  1. Verifica que exista .env y que la base de datos esté al día con Alembic.
  2. Compila frontend/dist si no existe (o si se indica -Recompilar).
  3. Inicia FastAPI (uvicorn en 127.0.0.1:8000) y Caddy (sirviendo frontend/dist + /api).
  4. Al cerrar con Ctrl+C detiene ambos procesos limpiamente.

.EXAMPLE
  .\scripts\iniciar_produccion.ps1
  .\scripts\iniciar_produccion.ps1 -Recompilar -Direccion ":8080"
#>
param(
    [string]$Direccion = ':8080',
    [int]$PuertoBackend = 8000,
    [int]$Workers = 2,
    [switch]$Recompilar
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz

$python = Join-Path $raiz '.venv\Scripts\python.exe'
$alembic = Join-Path $raiz '.venv\Scripts\alembic.exe'
if (-not (Test-Path $python)) { throw "No se encontró el entorno virtual en $python" }
if (-not (Test-Path (Join-Path $raiz '.env'))) { throw 'No existe .env en la raíz del proyecto.' }

# 1. Compilar frontend si hace falta (apuntando siempre a /api en el mismo origen)
$distIndex = Join-Path $raiz 'frontend\dist\index.html'
if ($Recompilar -or -not (Test-Path $distIndex)) {
    Write-Host 'Compilando frontend de producción (VITE_API_URL=/api)...' -ForegroundColor Cyan
    $env:VITE_API_URL = '/api'
    Push-Location (Join-Path $raiz 'frontend')
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Falló npm run build.' }
    } finally {
        Pop-Location
        Remove-Item Env:VITE_API_URL -ErrorAction SilentlyContinue
    }
}

# 2. Verificar que Caddy esté instalado
$caddy = Get-Command 'caddy.exe' -ErrorAction SilentlyContinue
if (-not $caddy) {
    throw "No se encontró caddy.exe en el PATH. Instálelo una sola vez con: winget install CaddyServer.Caddy"
}

# 3. Aviso preventivo si hay migraciones pendientes
& $alembic check *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Warning 'La base de datos tiene migraciones pendientes o difiere del esquema. Ejecute: alembic upgrade head'
}

$env:SITE_ADDRESS = $Direccion
Write-Host "Iniciando backend uvicorn en 127.0.0.1:$PuertoBackend ($Workers workers)..." -ForegroundColor Green
$procBackend = Start-Process -FilePath $python `
    -ArgumentList "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "$PuertoBackend", "--workers", "$Workers" `
    -WorkingDirectory $raiz -PassThru -NoNewWindow

try {
    Start-Sleep -Seconds 2
    Write-Host "Iniciando Caddy en $Direccion (logs del ERP en logs\erp.log). Presione Ctrl+C para detener." -ForegroundColor Green
    & $caddy.Source run --config (Join-Path $raiz 'Caddyfile')
} finally {
    if ($procBackend -and -not $procBackend.HasExited) {
        Write-Host 'Deteniendo backend uvicorn...' -ForegroundColor Yellow
        Stop-Process -Id $procBackend.Id -Force -ErrorAction SilentlyContinue
    }
    Remove-Item Env:SITE_ADDRESS -ErrorAction SilentlyContinue
}
