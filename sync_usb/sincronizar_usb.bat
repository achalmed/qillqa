@echo off
REM Lanzador del sincronizador USB de Qillqa (Windows). Requiere Python 3.
python "%~dp0sincronizar_usb.py" %*
echo.
pause
