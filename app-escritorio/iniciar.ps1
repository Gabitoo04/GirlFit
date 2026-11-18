# =============================================
# GIRL FIT - Abrir y cerrar el sistema con un solo ícono ("GIRL FIT")
# =============================================
# Al abrir: muestra "Iniciando GIRL FIT...", enciende MySQL si está apagado y arranca el servidor en
#   segundo plano; la ventana entra sola al sistema.
# Al cerrar la ventana con la X: apaga el servidor y MySQL de forma segura, pero SOLO lo que este
#   ícono encendió (si ya tenías "npm run dev" o MySQL de XAMPP encendidos, se quedan como estaban).
# Si la app ya está abierta, el ícono solo abre otra ventana (no enciende ni apaga nada).
. (Join-Path $PSScriptRoot 'comun.ps1')

$unico = New-Object System.Threading.Mutex($false, 'Local\GIRLFIT_App')
if (-not $unico.WaitOne(0)) {
  Registrar 'La app ya estaba abierta: se abre otra ventana.'
  AbrirVentana "$Url/login" | Out-Null
  exit 0
}

try {
  $encendiMySql = $false; $encendiServidor = $false
  if ((MySqlEncendido) -and (ServidorEncendido)) {
    Registrar 'Ya estaba encendido: se abre la ventana.'
    $ventana = AbrirVentana "$Url/login"
  } else {
    $cargando = (Join-Path $PSScriptRoot 'cargando.html').Replace('\', '/')
    $ventana = AbrirVentana ("file:///" + $cargando + "?puerto=$Puerto")

    if (-not (MySqlEncendido)) {
      Registrar 'Encendiendo MySQL...'
      if (-not (EncenderMySql)) { Registrar 'ERROR: MySQL no encendió en 30 s. Revisar C:\xampp\mysql\data\mysql_error.log'; exit 1 }
      $encendiMySql = $true
      Registrar 'MySQL encendido.'
    }

    if (-not (ServidorEncendido)) {
      # Panel en React: se compila si no existe o si su código cambió desde la última compilación (unos segundos)
      $panel = Join-Path $Raiz 'frontend\panel-react'
      $compilado = Join-Path $panel 'dist\index.html'
      $ultimo = Get-ChildItem (Join-Path $panel 'src'), (Join-Path $panel 'index.html') -Recurse -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if (-not (Test-Path $compilado) -or ($ultimo -and $ultimo.LastWriteTime -gt (Get-Item $compilado).LastWriteTime)) {
        Registrar 'Compilando el panel...'
        $npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
        if ($npm) {
          $c = Start-Process $npm -ArgumentList 'run', 'build:panel' -WorkingDirectory $Raiz -WindowStyle Hidden -Wait -PassThru `
                -RedirectStandardOutput (Join-Path $Logs 'compilar-panel.log') -RedirectStandardError (Join-Path $Logs 'compilar-panel-errores.log')
          Registrar $(if ($c.ExitCode -eq 0) { 'Panel compilado.' } else { 'AVISO: no se pudo compilar el panel; se usa el anterior (o el marco antiguo). Ver logs\compilar-panel-errores.log' })
        } else { Registrar 'AVISO: no se encontró npm para compilar el panel.' }
      }
      Registrar 'Arrancando el servidor...'
      $p = ArrancarServidor
      if (-not $p) { exit 1 }
      $encendiServidor = $true; $idServidor = $p.Id
    }
  }

  # Esperar a que se cierre la ventana (sin Edge no se puede saber: se deja todo encendido). Mientras tanto, si el
  # servidor que arrancó este ícono se cae, se vuelve a arrancar solo (VigilarServidor, en comun.ps1).
  if (-not $ventana) { Registrar 'Sin Edge: se abrió el navegador predeterminado; cerrar con cerrar.vbs.'; exit 0 }
  if ($encendiServidor) { $idServidor = VigilarServidor $ventana $idServidor } else { $ventana.WaitForExit() }
  Registrar 'Ventana cerrada.'
  if ($encendiServidor -and $idServidor) { DetenerServidor $idServidor }   # solo el que arrancó este ícono (0: ya no corre)
  if ($encendiMySql) { ApagarMySql | Out-Null }
  if (-not $encendiServidor -and -not $encendiMySql) { Registrar 'Se deja encendido lo que ya estaba encendido antes de abrir la app.' }
} finally {
  $unico.ReleaseMutex()
}
