# =============================================
# GIRL FIT - Crear los íconos "Iniciar GIRL FIT" y "Cerrar GIRL FIT"
# =============================================
# En el escritorio y en el menú Inicio. Se puede volver a ejecutar sin problema (los reemplaza).
# Uso: clic derecho -> "Ejecutar con PowerShell", o en una terminal: powershell -ExecutionPolicy Bypass -File crear-accesos.ps1
$aqui = $PSScriptRoot
$icono = Join-Path (Split-Path -Parent $aqui) 'frontend\img\app\girlfit.ico'
$shell = New-Object -ComObject WScript.Shell
$destinos = @([Environment]::GetFolderPath('Desktop'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'GIRL FIT'))
New-Item -ItemType Directory -Force -Path $destinos[1] | Out-Null
foreach ($carpeta in $destinos) {
  foreach ($par in @(@('Iniciar GIRL FIT', 'iniciar.vbs', 'Abre el sistema GIRL FIT (enciende la base de datos y el servidor)'),
                     @('Cerrar GIRL FIT', 'cerrar.vbs', 'Cierra GIRL FIT y apaga la base de datos de forma segura'))) {
    $acceso = $shell.CreateShortcut((Join-Path $carpeta ($par[0] + '.lnk')))
    $acceso.TargetPath = "$env:WINDIR\System32\wscript.exe"
    $acceso.Arguments = '"' + (Join-Path $aqui $par[1]) + '"'
    $acceso.WorkingDirectory = $aqui
    $acceso.IconLocation = "$icono,0"
    $acceso.Description = $par[2]
    $acceso.Save()
  }
}
Write-Host "Listo: íconos creados en el escritorio y en el menú Inicio (carpeta GIRL FIT)."
