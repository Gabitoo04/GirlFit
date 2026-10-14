# =============================================
# GIRL FIT - Cerrar el sistema de forma segura (ícono "Cerrar GIRL FIT")
# =============================================
# Primero detiene el servidor (ya no llegan cambios) y luego apaga MySQL con "mysqladmin shutdown":
# MySQL guarda todo y se cierra solo. Nunca se fuerza el cierre de MySQL (eso daña la base de datos).
. (Join-Path $PSScriptRoot 'comun.ps1')
Add-Type -AssemblyName PresentationFramework

$servidor = @(ProcesosServidor)
foreach ($p in $servidor) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue; Registrar "Servidor detenido (proceso $($p.ProcessId))." }
Remove-Item $PidFile -ErrorAction SilentlyContinue

$mensaje = 'GIRL FIT se cerró correctamente. Ya puedes apagar la computadora.'
if (MySqlEncendido) {
  & "$MySqlBin\mysqladmin.exe" -u root shutdown 2>$null | Out-Null
  for ($i = 0; $i -lt 40 -and (MySqlEncendido); $i++) { Start-Sleep -Milliseconds 500 }
  if (MySqlEncendido) { $mensaje = 'El servidor se cerró, pero MySQL sigue encendido. Espera unos segundos y vuelve a intentar.'; Registrar 'AVISO: MySQL no se apagó.' }
  else { Registrar 'MySQL apagado de forma segura.' }
}
[System.Windows.MessageBox]::Show($mensaje, 'GIRL FIT', 'OK', 'Information') | Out-Null
