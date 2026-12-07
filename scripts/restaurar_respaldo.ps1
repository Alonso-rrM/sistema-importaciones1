<#
.SYNOPSIS
  Restaura un respaldo (.dump) en una base NUEVA. Nunca sobrescribe una base existente.

.DESCRIPTION
  Sirve para comprobar que un respaldo funciona o para recuperar datos sin tocar la base real.
  Si la base de destino ya existe, se detiene. Para reemplazar la base real hay que hacerlo a mano y con cuidado
  (ver README.md, seccion Respaldos).

.EXAMPLE
  .\scripts\restaurar_respaldo.ps1 -Archivo C:\respaldos_importaciones\automaticos\importaciones_db_20261208_210000.dump -BaseDestino importaciones_restaurada
#>
param(
    [Parameter(Mandatory = $true)][string]$Archivo,
    [Parameter(Mandatory = $true)][string]$BaseDestino,
    [string]$Servidor = 'localhost',
    [string]$Puerto = '5432',
    [string]$Usuario = 'postgres',
    [string]$CarpetaPostgres = ''
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path $Archivo)) { throw "No existe el archivo $Archivo" }
if ($BaseDestino -notmatch '^[A-Za-z0-9_]+$') { throw 'El nombre de la base solo puede tener letras, numeros y guion bajo.' }

function Buscar-Herramienta([string]$nombre) {
    if ($CarpetaPostgres) { return (Join-Path $CarpetaPostgres "$nombre.exe") }
    $comando = Get-Command "$nombre.exe" -ErrorAction SilentlyContinue
    if ($comando) { return $comando.Source }
    $carpetaBin = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin' -Directory -ErrorAction SilentlyContinue |
        Sort-Object { [int]($_.Parent.Name -replace '\D', '0') } -Descending | Select-Object -First 1
    if ($carpetaBin) { return (Join-Path $carpetaBin.FullName "$nombre.exe") }
    throw "No se encontro $nombre.exe. Indique -CarpetaPostgres."
}

$psql = Buscar-Herramienta 'psql'
$pgRestore = Buscar-Herramienta 'pg_restore'

$existe = & $psql -h $Servidor -p $Puerto -U $Usuario -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$BaseDestino'"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar PostgreSQL (revise usuario y clave).' }
if ($existe -match '1') { throw "La base '$BaseDestino' ya existe. Elija otro nombre: este script no sobrescribe bases." }

& $psql -h $Servidor -p $Puerto -U $Usuario -d postgres -c "CREATE DATABASE $BaseDestino"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la base de destino.' }

& $pgRestore -h $Servidor -p $Puerto -U $Usuario -d $BaseDestino --no-owner -- $Archivo
if ($LASTEXITCODE -ne 0) { throw "pg_restore fallo: la base '$BaseDestino' quedo creada pero incompleta. Revise la salida de arriba y borrela con: DROP DATABASE $BaseDestino" }

Write-Host "Respaldo restaurado en la base '$BaseDestino'. Verifique: SELECT COUNT(*) FROM registro_gastos;"
