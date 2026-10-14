# =============================================
# GIRL FIT - Iniciar el sistema (ícono "Iniciar GIRL FIT")
# =============================================
# 1. Abre la ventana de la app con la pantalla "Iniciando..." (aparece al instante).
# 2. Enciende MySQL si está apagado (nunca toca los datos).
# 3. Arranca el servidor en segundo plano si no está corriendo.
# La pantalla de carga entra sola al sistema cuando el servidor responde.
. (Join-Path $PSScriptRoot 'comun.ps1')

if ((MySqlEncendido) -and (ServidorEncendido)) {
  Registrar 'Ya estaba encendido: se abre la ventana.'
  AbrirVentana "$Url/login"
  exit 0
}

$cargando = (Join-Path $PSScriptRoot 'cargando.html').Replace('\', '/')
AbrirVentana ("file:///" + $cargando + "?puerto=$Puerto")

if (-not (MySqlEncendido)) {
  Registrar 'Encendiendo MySQL...'
  Start-Process "$MySqlBin\mysqld.exe" -ArgumentList "--defaults-file=`"$MySqlBin\my.ini`"", '--standalone' -WindowStyle Hidden
  for ($i = 0; $i -lt 60 -and -not (MySqlEncendido); $i++) { Start-Sleep -Milliseconds 500 }
  if (-not (MySqlEncendido)) { Registrar 'ERROR: MySQL no encendió en 30 s. Revisar C:\xampp\mysql\data\mysql_error.log'; exit 1 }
  Registrar 'MySQL encendido.'
}

if (-not (ServidorEncendido)) {
  Registrar 'Arrancando el servidor...'
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { Registrar 'ERROR: no se encontró Node.js'; exit 1 }
  $p = Start-Process $node -ArgumentList 'src/server.js' -WorkingDirectory $Backend -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $Logs 'servidor.log') -RedirectStandardError (Join-Path $Logs 'servidor-errores.log')
  Set-Content -Path $PidFile -Value $p.Id
  for ($i = 0; $i -lt 60 -and -not (ServidorEncendido); $i++) { Start-Sleep -Milliseconds 500 }
  if (ServidorEncendido) { Registrar "Servidor listo en $Url (proceso $($p.Id))." }
  else { Registrar 'ERROR: el servidor no respondió en 30 s. Revisar logs\servidor-errores.log' ; exit 1 }
}
