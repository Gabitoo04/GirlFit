# =============================================
# GIRL FIT - Apagar todo (emergencia)
# =============================================
# Normalmente no hace falta: al cerrar la ventana de GIRL FIT se apaga solo. Úsalo si quedó algo
# encendido (por ejemplo, si se cerró la sesión de Windows con la app abierta): detiene el servidor
# (también un "npm run dev") y apaga MySQL de forma segura.
. (Join-Path $PSScriptRoot 'comun.ps1')
Add-Type -AssemblyName PresentationFramework
DetenerServidor
$ok = ApagarMySql
$mensaje = if ($ok) { 'GIRL FIT se apagó correctamente. Ya puedes apagar la computadora.' } else { 'El servidor se detuvo, pero MySQL sigue encendido. Espera unos segundos y vuelve a intentar.' }
[System.Windows.MessageBox]::Show($mensaje, 'GIRL FIT', 'OK', 'Information') | Out-Null
