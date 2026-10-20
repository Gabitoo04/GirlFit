# =============================================
# GIRL FIT - Crear el ícono "GIRL FIT" (escritorio y menú Inicio)
# =============================================
# Un solo ícono: abre el sistema y, al cerrar la ventana, lo apaga todo de forma segura.
# Se puede volver a ejecutar sin problema (reemplaza el ícono y quita los antiguos "Iniciar/Cerrar").
# Uso: clic derecho -> "Ejecutar con PowerShell", o: powershell -ExecutionPolicy Bypass -File crear-accesos.ps1
$aqui = $PSScriptRoot
$icono = Join-Path (Split-Path -Parent $aqui) 'frontend\compartido\img\app\girlfit.ico'
$shell = New-Object -ComObject WScript.Shell
$destinos = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'GIRL FIT'))
New-Item -ItemType Directory -Force -Path $destinos[1] | Out-Null
foreach ($carpeta in $destinos) {
  Remove-Item (Join-Path $carpeta 'Iniciar GIRL FIT.lnk'), (Join-Path $carpeta 'Cerrar GIRL FIT.lnk') -ErrorAction SilentlyContinue
  $acceso = $shell.CreateShortcut((Join-Path $carpeta 'GIRL FIT.lnk'))
  $acceso.TargetPath = "$env:WINDIR\System32\wscript.exe"
  $acceso.Arguments = '"' + (Join-Path $aqui 'iniciar.vbs') + '"'
  $acceso.WorkingDirectory = $aqui
  $acceso.IconLocation = "$icono,0"
  $acceso.Description = 'Abre GIRL FIT. Al cerrar la ventana, se apaga todo de forma segura.'
  $acceso.Save()
}
Write-Host 'Listo: ícono "GIRL FIT" en el escritorio y en el menú Inicio.'
