# =============================================
# GIRL FIT - Bajar a la laptop el respaldo del servidor en la nube
# =============================================
# Lo corre cada noche la tarea de Windows "GIRL FIT Respaldo del servidor" (23:45, o al prender la laptop si
# estaba apagada). Copia el respaldo más reciente del servidor a la carpeta de Google Drive, verifica que esté
# completo y conserva los últimos 14. Si algo falla, avisa con una ventana.
# Uso manual:  powershell -ExecutionPolicy Bypass -File deploy\bajar-respaldo-servidor.ps1
param(
  [string]$Servidor = 'ubuntu@3.17.19.67',
  [string]$Llave = "$env:USERPROFILE\.ssh\girlfit.pem",
  [string]$Destino = 'G:\Mi unidad\GIRLFIT_respaldos\servidor-aws',
  [int]$Conservar = 14
)
$ErrorActionPreference = 'Stop'
$log = Join-Path $PSScriptRoot '..\backups\respaldos-servidor.log'
function Escribir-Log($msg) {
  $linea = "[$(Get-Date -Format 'dd/MM/yyyy HH:mm')] $msg"
  Write-Output $linea
  try { New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null; Add-Content -Path $log -Value $linea -Encoding utf8 } catch {}
}
function Mostrar-Aviso($msg) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show($msg, 'GIRL FIT - Respaldo del servidor', 'OK', 'Warning') | Out-Null
}

try {
  if (-not (Test-Path $Llave)) { throw "No se encontró la llave SSH en $Llave" }
  New-Item -ItemType Directory -Force $Destino | Out-Null
  $opciones = @('-i', $Llave, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', '-o', 'StrictHostKeyChecking=accept-new')

  # Nombre del respaldo más reciente en el servidor
  $remoto = (& ssh @opciones $Servidor 'ls -t /opt/girlfit/backups/girlfit_db_auto_*.sql 2>/dev/null | head -1').Trim()
  if ($LASTEXITCODE -ne 0 -or -not $remoto) { throw 'No se pudo leer la lista de respaldos del servidor (¿sin internet o servidor apagado?).' }
  $nombre = Split-Path $remoto -Leaf
  $local = Join-Path $Destino $nombre

  if (Test-Path $local) {
    Escribir-Log "Ya estaba bajado: $nombre"
  } else {
    $temporal = "$local.parcial"
    & scp @opciones "${Servidor}:$remoto" $temporal
    if ($LASTEXITCODE -ne 0) { throw "Falló la copia de $nombre" }
    # Completo = termina con la marca de mysqldump/mariadb-dump
    $final = Get-Content $temporal -Tail 3 -Encoding utf8 | Out-String
    if ($final -notmatch 'Dump completed') { Remove-Item $temporal -Force; throw "El respaldo $nombre llegó incompleto" }
    Move-Item $temporal $local -Force
    Escribir-Log ("OK {0} ({1:N0} KB)" -f $nombre, ((Get-Item $local).Length / 1KB))
  }

  # Los archivos del sistema de esa misma noche (configuración, logos, fotos de progreso, comprobantes de Yape)
  $remotoArch = $remoto -replace '\.sql$', '_archivos.tar.gz'
  $nombreArch = Split-Path $remotoArch -Leaf
  $localArch = Join-Path $Destino $nombreArch
  if (-not (Test-Path $localArch)) {
    & ssh @opciones $Servidor "test -f $remotoArch"
    if ($LASTEXITCODE -eq 0) {
      & scp @opciones "${Servidor}:$remotoArch" "$localArch.parcial"
      if ($LASTEXITCODE -ne 0) { throw "Falló la copia de $nombreArch" }
      & "$env:SystemRoot\System32	ar.exe" -tzf "$localArch.parcial" | Out-Null
      if ($LASTEXITCODE -ne 0) { Remove-Item "$localArch.parcial" -Force; throw "El respaldo $nombreArch llegó dañado" }
      Move-Item "$localArch.parcial" $localArch -Force
      Escribir-Log ("OK {0} ({1:N0} KB)" -f $nombreArch, ((Get-Item $localArch).Length / 1KB))
    }
  }

  # Conservar solo los últimos N de cada tipo
  foreach ($filtro in 'girlfit_db_auto_*.sql', 'girlfit_db_auto_*_archivos.tar.gz') {
    Get-ChildItem $Destino -Filter $filtro | Sort-Object Name -Descending | Select-Object -Skip $Conservar |
      ForEach-Object { Remove-Item $_.FullName -Force; Escribir-Log "Borrado por antigüedad: $($_.Name)" }
  }
} catch {
  Escribir-Log "ERROR $($_.Exception.Message)"
  Mostrar-Aviso "No se pudo bajar el respaldo del servidor:`n$($_.Exception.Message)`n`nSe volverá a intentar en la próxima ejecución."
  exit 1
}
