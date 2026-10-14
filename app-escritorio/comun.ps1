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
$Url = "http://localhost:$Puerto"

function Registrar($texto) { Add-Content -Path (Join-Path $Logs 'app-escritorio.log') -Value ("[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $texto) -Encoding UTF8 }

function MySqlEncendido {
  & "$MySqlBin\mysqladmin.exe" -u root ping 2>$null | Out-Null
  return ($LASTEXITCODE -eq 0)
}

function ServidorEncendido {
  try { $r = Invoke-WebRequest "$Url/login" -UseBasicParsing -TimeoutSec 2 -MaximumRedirection 0 -ErrorAction Stop; return $true }
  catch { return [bool]($_.Exception.Response) }   # una redirección o error HTTP también significa que responde
}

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

# Edge abre el sistema como una ventana propia (sin pestañas ni barra de direcciones)
function AbrirVentana($destino) {
  $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($edge) { Start-Process $edge -ArgumentList "--app=$destino", '--window-size=1366,800' }
  else { Start-Process $destino }   # sin Edge: el navegador predeterminado
}
