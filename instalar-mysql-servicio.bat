@echo off
rem =============================================
rem GIRL FIT - Instalar MySQL como servicio de Windows (ejecutar UNA sola vez)
rem =============================================
rem Problema: si apagas la laptop con MySQL encendido, Windows lo mata a la fuerza y la base se dana.
rem Solucion: como servicio, Windows le avisa a MySQL antes de apagar y este guarda todo y se cierra solo.
rem Ademas MySQL queda encendido siempre, asi el respaldo diario de las 23:30 nunca falla por estar apagado.
rem La app de escritorio (icono GIRL FIT) sigue funcionando igual: si MySQL ya esta encendido, no lo toca.
rem Para deshacerlo: quitar-mysql-servicio.bat

set MYSQLBIN=C:\xampp\mysql\bin
set SERVICIO=mysql

rem --- Pedir permisos de administrador si no los tiene ---
net session >nul 2>&1
if not %errorlevel%==0 (
  echo Pidiendo permisos de administrador...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

sc query %SERVICIO% >nul 2>&1
if %errorlevel%==0 (
  echo El servicio "%SERVICIO%" ya estaba instalado. No se hizo ningun cambio.
  goto fin
)

if not exist "%MYSQLBIN%\mysqld.exe" (
  echo ERROR: no se encontro %MYSQLBIN%\mysqld.exe
  goto fin
)

echo 1/4 Apagando MySQL de forma segura (si estaba encendido)...
"%MYSQLBIN%\mysqladmin.exe" -u root shutdown >nul 2>&1
timeout /t 5 /nobreak >nul

echo 2/4 Registrando el servicio...
"%MYSQLBIN%\mysqld.exe" --install %SERVICIO% --defaults-file="%MYSQLBIN%\my.ini"
if not %errorlevel%==0 (
  echo ERROR: no se pudo registrar el servicio.
  goto fin
)
sc config %SERVICIO% start= auto >nul

echo 3/4 Dando a los servicios hasta 20 segundos para cerrarse al apagar Windows...
reg add "HKLM\SYSTEM\CurrentControlSet\Control" /v WaitToKillServiceTimeout /t REG_SZ /d 20000 /f >nul

echo 4/4 Encendiendo MySQL como servicio...
net start %SERVICIO%

echo.
echo Listo. Desde ahora MySQL se enciende con Windows y se apaga de forma segura al apagar la laptop.
echo En el panel de XAMPP veras MySQL marcado como servicio ("Svc"); no uses su boton Stop.

:fin
echo.
pause

