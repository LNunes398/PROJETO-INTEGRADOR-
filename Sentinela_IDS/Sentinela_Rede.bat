@echo off
title Sentinela - Rede
echo ============================================
echo   SENTINELA - IP, REDE, SCANNER E SIMULADOR
echo ============================================

if not exist "%~dp0scanner\scanner.py" (
    echo Nao encontrei a pasta scanner. Extraia o zip inteiro antes de abrir.
    echo.
    pause
    exit /b
)
cd /d "%~dp0scanner"

rem fecha uma copia antiga do programa que tenha ficado aberta
for /f "tokens=5" %%P in ('netstat -ano ^| findstr ":8765 " ^| findstr LISTENING') do taskkill /F /PID %%P >nul 2>&1

echo Seu IP e a rede aparecem logo abaixo. Deixe esta janela aberta (feche para encerrar).
echo O simulador abre no navegador em http://127.0.0.1:8765/simulador
echo.
start "" cmd /c "ping -n 4 127.0.0.1 >nul & start http://127.0.0.1:8765/simulador"

python --version >nul 2>&1
if not errorlevel 1 (
    python scanner.py
    goto FIM
)
py -3 --version >nul 2>&1
if not errorlevel 1 (
    py -3 scanner.py
    goto FIM
)
echo Python nao encontrado. Instale em python.org marcando "Add Python to PATH".
:FIM
echo.
pause
