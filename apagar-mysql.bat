@echo off
rem =============================================
rem GIRL FIT - Apagar MySQL de forma segura (doble clic antes de apagar la PC)
rem =============================================
rem El boton "Stop" de XAMPP cierra MySQL a la fuerza; si eso coincide con una escritura, la base se daña
rem ("MySQL shutdown unexpectedly"). Este archivo le pide a MySQL que se apague solo, guardando todo.
echo Apagando MySQL de forma segura...
"C:\xampp\mysql\bin\mysqladmin.exe" -u root shutdown
if %errorlevel%==0 (
  echo.
  echo Listo: MySQL se apago correctamente. Ya puedes cerrar XAMPP y apagar la PC.
) else (
  echo.
  echo MySQL ya estaba apagado o no respondio. Si sigue encendido en XAMPP, espera unos segundos y vuelve a intentar.
)
echo.
pause
