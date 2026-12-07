<#
.SYNOPSIS
  Respaldo automatico de la base de datos del sistema de importaciones (PostgreSQL).

.DESCRIPTION
  Genera un archivo .dump (formato personalizado de pg_dump) con la fecha y la hora en su nombre,
  lo VERIFICA (que exista, que no este vacio y que pg_restore pueda leerlo), y borra los respaldos
  automaticos con mas de N dias. Solo toca archivos que ella misma creo (patron <base>_AAAAMMDD_HHMMSS.dump).
  Nunca modifica la base: pg_dump solo lee.

  Seguridad de la rotacion: aunque los respaldos tengan mas de N dias, SIEMPRE se conservan los
  -MinimoAConservar mas recientes (si el respaldo fallara muchos dias seguidos, no se borra el ultimo que sirve).
  Con -CopiarA se deja ademas una copia en otra carpeta (otro disco, unidad USB o carpeta de red).

  La conexion se toma de DATABASE_URL en el archivo .env de la raiz del proyecto (o de la variable
  de entorno DATABASE_URL si esta definida).

  Deja un registro en <Carpeta>\respaldo.log. Termina con codigo 0 si todo salio bien y 1 si fallo
  (asi el Programador de tareas de Windows lo marca como fallido).

.EXAMPLE
  .\scripts\respaldo_automatico.ps1
  .\scripts\respaldo_automatico.ps1 -Carpeta D:\respaldos -Dias 60
#>
param(
    [string]$Carpeta = 'C:\respaldos_importaciones\automaticos',
    [int]$Dias = 30,
    [string]$CarpetaPostgres = '',
    [int]$MinimoAConservar = 7,
    [string]$CopiarA = ''
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$registro = $null

function Escribir-Registro([string]$mensaje) {
    $linea = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $mensaje
    Write-Host $linea
    if ($script:registro) { Add-Content -Path $script:registro -Value $linea -Encoding UTF8 }
}

function Rotar-Respaldos([string]$carpeta, [string]$base) {
    # Borra los respaldos con mas de $Dias dias, pero nunca deja menos de $MinimoAConservar. Devuelve cuantos quedan.
    $limite = (Get-Date).AddDays(-$Dias)
    $patron = '^' + [regex]::Escape($base) + '_\d{8}_\d{6}\.dump$'
    $todos = @(Get-ChildItem -Path $carpeta -File | Where-Object { $_.Name -match $patron } | Sort-Object LastWriteTime -Descending)
    $candidatos = @($todos | Select-Object -Skip $MinimoAConservar | Where-Object { $_.LastWriteTime -lt $limite })
    foreach ($archivo in $candidatos) {
        Remove-Item -Path $archivo.FullName -Force
        Escribir-Registro "Borrado por antiguedad (> $Dias dias): $($archivo.Name)"
    }
    return ($todos.Count - $candidatos.Count)
}

function Buscar-Herramienta([string]$nombre) {
    if ($CarpetaPostgres) {
        $ruta = Join-Path $CarpetaPostgres "$nombre.exe"
        if (Test-Path $ruta) { return $ruta }
        throw "No se encontro $nombre.exe en $CarpetaPostgres"
    }
    $comando = Get-Command "$nombre.exe" -ErrorAction SilentlyContinue
    if ($comando) { return $comando.Source }
    $candidatas = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin' -Directory -ErrorAction SilentlyContinue |
        Sort-Object { [int]($_.Parent.Name -replace '\D', '0') } -Descending
    foreach ($carpetaBin in $candidatas) {
        $ruta = Join-Path $carpetaBin.FullName "$nombre.exe"
        if (Test-Path $ruta) { return $ruta }
    }
    throw "No se encontro $nombre.exe. Indique la carpeta con -CarpetaPostgres (por ejemplo 'C:\Program Files\PostgreSQL\18\bin')."
}

function Leer-UrlDeLaBase {
    if ($env:DATABASE_URL) { return $env:DATABASE_URL }
    $archivoEnv = Join-Path $raiz '.env'
    if (-not (Test-Path $archivoEnv)) { throw "No existe $archivoEnv y DATABASE_URL no esta definida." }
    $linea = Get-Content $archivoEnv -Encoding UTF8 | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
    if (-not $linea) { throw "No se encontro DATABASE_URL en $archivoEnv." }
    return (($linea -split '=', 2)[1]).Trim().Trim('"').Trim("'")
}

try {
    New-Item -ItemType Directory -Force -Path $Carpeta | Out-Null
    $script:registro = Join-Path $Carpeta 'respaldo.log'
    # El registro no debe crecer sin limite: pasado 1 MB se guarda como respaldo.log.anterior y se empieza otro.
    if ((Test-Path $script:registro) -and (Get-Item $script:registro).Length -gt 1MB) {
        Move-Item -Path $script:registro -Destination "$($script:registro).anterior" -Force
    }

    $url = Leer-UrlDeLaBase
    if ($url -notmatch '^postgres(?:ql)?(?:\+\w+)?://([^:@/]+)(?::(.*))?@([^:/@]+)(?::(\d+))?/([^?]+)') {
        throw 'DATABASE_URL no tiene el formato postgresql://usuario:clave@servidor:puerto/base.'
    }
    $usuario = [uri]::UnescapeDataString($Matches[1])
    $clave = if ($Matches[2]) { [uri]::UnescapeDataString($Matches[2]) } else { '' }
    $servidor = $Matches[3]
    $puerto = if ($Matches[4]) { $Matches[4] } else { '5432' }
    $base = $Matches[5]
    # El nombre de la base se pasa como opcion de pg_dump: no puede empezar con '-' ni traer caracteres raros.
    if ($base -notmatch '^[A-Za-z0-9_][A-Za-z0-9_.]*$') { throw "El nombre de la base ('$base') tiene caracteres no permitidos." }

    $pgDump = Buscar-Herramienta 'pg_dump'
    $pgRestore = Buscar-Herramienta 'pg_restore'

    $env:PGPASSWORD = $clave
    $sello = Get-Date -Format 'yyyyMMdd_HHmmss'
    $final = Join-Path $Carpeta ("{0}_{1}.dump" -f $base, $sello)
    $parcial = "$final.parcial"

    Escribir-Registro "Inicio del respaldo de '$base' en ${servidor}:$puerto"
    # pg_dump puede escribir avisos por stderr aunque termine bien: en Windows PowerShell 5.1 eso se tomaria como error.
    $ErrorActionPreference = 'Continue'
    & $pgDump -h $servidor -p $puerto -U $usuario -Fc -f $parcial "--dbname=$base"
    $codigoDump = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($codigoDump -ne 0) { throw "pg_dump termino con codigo $codigoDump." }

    if (-not (Test-Path $parcial) -or (Get-Item $parcial).Length -le 0) { throw 'El respaldo quedo vacio o no se creo.' }
    $ErrorActionPreference = 'Continue'
    & $pgRestore --list $parcial *> $null
    $codigoLectura = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($codigoLectura -ne 0) { throw 'El respaldo generado no se puede leer con pg_restore (esta danado).' }

    Move-Item -Path $parcial -Destination $final
    Escribir-Registro ("OK: {0} ({1:N0} bytes)" -f $final, (Get-Item $final).Length)

    $cantidad = Rotar-Respaldos $Carpeta $base
    Get-ChildItem -Path $Carpeta -Filter '*.parcial' -File -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-1) } | Remove-Item -Force

    Escribir-Registro "Fin. Respaldos guardados de '$base': $cantidad"

    if ($CopiarA) {
        # La copia en otro lugar protege si se danan la PC o su disco. Si falla, el respaldo local ya existe, pero se avisa con error.
        New-Item -ItemType Directory -Force -Path $CopiarA | Out-Null
        Copy-Item -Path $final -Destination $CopiarA -Force
        $copia = Join-Path $CopiarA (Split-Path -Leaf $final)
        if (-not (Test-Path $copia) -or (Get-Item $copia).Length -ne (Get-Item $final).Length) { throw "La copia en $CopiarA no quedo completa." }
        $enCopia = Rotar-Respaldos $CopiarA $base
        Escribir-Registro "Copia verificada en ${CopiarA} (guardados alli: $enCopia)"
    }
    exit 0
}
catch {
    Escribir-Registro "ERROR: $($_.Exception.Message)"
    if ($parcial -and (Test-Path $parcial)) { Remove-Item $parcial -Force -ErrorAction SilentlyContinue }
    exit 1
}
finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
