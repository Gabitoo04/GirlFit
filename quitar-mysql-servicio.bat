@echo off
rem =============================================
rem GIRL FIT - Quitar el servicio de MySQL (deshace instalar-mysql-servicio.bat)
rem =============================================
set MYSQLBIN=C:\xampp\mysql\bin
set SERVICIO=mysql

net session >nul 2>&1
if not %errorlevel%==0 (
  echo Pidiendo permisos de administrador...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

sc query %SERVICIO% >nul 2>&1
if not %errorlevel%==0 (
  echo El servicio "%SERVICIO%" no esta instalado. No se hizo ningun cambio.
  goto fin
)

echo Deteniendo MySQL de forma segura...
net stop %SERVICIO%
"%MYSQLBIN%\mysqld.exe" --remove %SERVICIO%
echo.
echo Listo. MySQL vuelve a encenderse solo con el icono GIRL FIT o desde XAMPP.

:fin
echo.
pause

