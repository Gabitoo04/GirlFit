# Rutas y utilidades comunes (las usan iniciar.ps1 y cerrar.ps1)
$Raiz     = Split-Path -Parent $PSScriptRoot
$Backend  = Join-Path $Raiz 'backend'
$Logs     = Join-Path $Raiz 'logs'
$MySqlBin = 'C:\xampp\mysql\bin'
$PidFile  = Join-Path $Logs 'servidor.pid'
New-Item -ItemType Directory -Force -Path $Logs | Out-Null

# Puerto del servidor: el de backend\.env (PORT=...) o 3000
$Puerto = 3000
$envFile = Join-Path $Backend '.env'
if (Test-Path $envFile) {
  $linea = Get-Content $envFile | Where-Object { $_ -match '^\s*PORT\s*=\s*(\d+)' } | Select-Object -First 1
  if ($linea -and $linea -match '(\d+)') { $Puerto = [int]$Matches[1] }
}
if ($env:GIRLFIT_PUERTO) { $Puerto = [int]$env:GIRLFIT_PUERTO }   # para pruebas (otro puerto)
$Url = "http://localhost:$Puerto"

function Registrar($texto) { Add-Content -Path (Join-Path $Logs 'app-escritorio.log') -Value ("[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff'), $texto) -Encoding UTF8 }

# ¿Hay algo escuchando en ese puerto? Se revisa el puerto directamente: tarda menos de medio segundo.
# (Antes se preguntaba con mysqladmin y con una petición web: con todo apagado tardaban 4 s y 2 s cada vez.)
function PuertoAbierto([int]$puerto) {
  $c = New-Object Net.Sockets.TcpClient
  try { return ($c.ConnectAsync('127.0.0.1', $puerto).Wait(400) -and $c.Connected) } catch { return $false } finally { $c.Close() }
}
$PuertoMySql = 3306
function MySqlEncendido { return (PuertoAbierto $PuertoMySql) }
# El servidor abre su puerto recién después de conectarse a la base: puerto abierto = listo para usar
function ServidorEncendido { return (PuertoAbierto $Puerto) }

# Proceso del servidor GIRL FIT: el que guardó iniciar.ps1 o uno con "src/server.js" (también npm run dev)
function ProcesosServidor {
  $lista = @()
  if (Test-Path $PidFile) {
    $id = [int](Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction SilentlyContinue
    if ($p -and $p.Name -eq 'node.exe') { $lista += $p }
  }
  $lista += Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'src[\\/]server\.js' }
  return $lista | Sort-Object ProcessId -Unique
}

# Edge abre el sistema como una ventana propia (sin pestañas ni barra de direcciones) con un perfil solo
# para GIRL FIT: así su proceso es independiente de tus otras ventanas de Edge y termina al cerrar la
# ventana con la X (iniciar.ps1 lo espera para apagar todo). Devuelve el proceso, o $null sin Edge.
$PerfilApp = Join-Path $env:LOCALAPPDATA 'GIRLFIT\ventana-app'
function AbrirVentana($destino) {
  $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $edge) { Start-Process $destino; return $null }   # sin Edge: el navegador predeterminado
  return Start-Process $edge -PassThru -ArgumentList "--user-data-dir=`"$PerfilApp`"", '--no-first-run', '--no-default-browser-check', '--disable-background-mode', "--app=$destino", '--window-size=1366,800'
}

# Apagado seguro: primero el servidor (ya no llegan cambios), luego MySQL con "mysqladmin shutdown"
# (guarda todo y se cierra solo; nunca a la fuerza, eso daña la base de datos)
# $soloId: detiene únicamente ese proceso (el que arrancó el ícono); sin él, todos los servidores GIRL FIT
function DetenerServidor([int]$soloId = 0) {
  $lista = if ($soloId) { @(Get-CimInstance Win32_Process -Filter "ProcessId=$soloId" | Where-Object { $_.Name -eq 'node.exe' }) } else { @(ProcesosServidor) }
  foreach ($p in $lista) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue; Registrar "Servidor detenido (proceso $($p.ProcessId))." }
  Remove-Item $PidFile -ErrorAction SilentlyContinue
}
function ApagarMySql {
  if (-not (MySqlEncendido)) { return $true }
  & "$MySqlBin\mysqladmin.exe" -u root shutdown 2>$null | Out-Null
  for ($i = 0; $i -lt 100 -and (MySqlEncendido); $i++) { Start-Sleep -Milliseconds 200 }
  $ok = -not (MySqlEncendido)
  Registrar ($(if ($ok) { 'MySQL apagado de forma segura.' } else { 'AVISO: MySQL no se apagó.' }))
  return $ok
}
