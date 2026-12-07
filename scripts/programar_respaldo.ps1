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
    [string]$NombreTarea = 'Respaldo importaciones'
)

$ErrorActionPreference = 'Stop'
$esAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $esAdmin) { throw 'Ejecute este script en PowerShell como Administrador.' }

$script = Join-Path $PSScriptRoot 'respaldo_automatico.ps1'
if (-not (Test-Path $script)) { throw "No se encontro $script" }

$argumentos = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Carpeta `"$Carpeta`" -Dias $Dias"
if ($CarpetaPostgres) { $argumentos += " -CarpetaPostgres `"$CarpetaPostgres`"" }

$accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $argumentos
$disparador = New-ScheduledTaskTrigger -Daily -At $Hora
$cuenta = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 2)

Register-ScheduledTask -TaskName $NombreTarea -Action $accion -Trigger $disparador -Principal $cuenta `
    -Settings $ajustes -Description 'Respaldo diario de la base del sistema de importaciones' -Force | Out-Null

Write-Host "Tarea '$NombreTarea' creada: todos los dias a las $Hora. Respaldos en $Carpeta (se conservan $Dias dias)."
Write-Host "Para probarla ahora: Start-ScheduledTask -TaskName '$NombreTarea'"
