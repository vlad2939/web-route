@echo off
setlocal

cd /d "%~dp0"
set "PORT=4173"

start "Web Route Player & Editor Server" powershell.exe -NoExit -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:%PORT%/"

endlocal
