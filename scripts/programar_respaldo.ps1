<#
.SYNOPSIS
  Crea (o reemplaza) la tarea programada de Windows que ejecuta el respaldo automatico todos los dias.

.DESCRIPTION
  Debe ejecutarse en PowerShell COMO ADMINISTRADOR. La tarea corre con la cuenta SYSTEM (no depende de que
  alguien haya iniciado sesion), y si la PC estaba apagada a la hora programada, lo hace al encenderse.

.EXAMPLE
  .\scripts\programar_respaldo.ps1                 # todos los dias a las 21:00
  .\scripts\programar_respaldo.ps1 -Hora 13:30 -Dias 60
#>
param(
    [string]$Hora = '21:00',
    [string]$Carpeta = 'C:\respaldos_importaciones\automaticos',
    [int]$Dias = 30,
    [string]$CarpetaPostgres = '',
    [string]$CopiarA = '',
    [string]$NombreTarea = 'Respaldo importaciones'
)

$ErrorActionPreference = 'Stop'
$esAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $esAdmin) { throw 'Ejecute este script en PowerShell como Administrador.' }

$script = Join-Path $PSScriptRoot 'respaldo_automatico.ps1'
if (-not (Test-Path $script)) { throw "No se encontro $script" }

# Los respaldos contienen TODOS los datos del negocio y las claves cifradas de los usuarios: solo el sistema y los
# administradores pueden entrar a la carpeta (se quitan los permisos heredados de C:\, que dejan leer a todos).
New-Item -ItemType Directory -Force -Path $Carpeta | Out-Null
& icacls.exe $Carpeta /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw "No se pudo restringir el acceso a $Carpeta." }

$argumentos = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Carpeta `"$Carpeta`" -Dias $Dias"
if ($CopiarA) { $argumentos += " -CopiarA `"$CopiarA`"" }
if ($CarpetaPostgres) { $argumentos += " -CarpetaPostgres `"$CarpetaPostgres`"" }

$accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $argumentos
$disparador = New-ScheduledTaskTrigger -Daily -At $Hora
$cuenta = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $NombreTarea -Action $accion -Trigger $disparador -Principal $cuenta `
    -Settings $ajustes -Description 'Respaldo diario de la base del sistema de importaciones' -Force | Out-Null

Write-Host "Tarea '$NombreTarea' creada: todos los dias a las $Hora. Respaldos en $Carpeta (se conservan $Dias dias)."
Write-Host "Acceso a la carpeta restringido a SYSTEM y Administradores."
Write-Host "Para probarla ahora: Start-ScheduledTask -TaskName '$NombreTarea'"
