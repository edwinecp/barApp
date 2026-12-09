@echo off
rem Doble clic: instala el servicio del cajon y deja la ventana abierta para ver el resultado
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar.ps1"
echo.
pause
