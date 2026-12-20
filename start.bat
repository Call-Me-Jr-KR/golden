@echo off
chcp 65001 >nul
title Golden Spatula Tactical Companion
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [INFO] Creating Python virtual environment...
    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
)

for /f "delims=" %%i in ('.\.venv\Scripts\python.exe -c "import socket; s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); s.connect(('8.8.8.8',80)); print(s.getsockname()[0]); s.close()" 2^>nul') do set LAN_IP=%%i
if "%LAN_IP%"=="" set LAN_IP=127.0.0.1

echo ========================================================
echo   Golden Spatula Tactical Companion (Set 19: Prismatic Tour)
echo ========================================================
echo   PC Browser     : http://localhost:8000
echo   Mobile / Tablet: http://%LAN_IP%:8000  (Same Wi-Fi)
echo ========================================================
echo   Press Ctrl+C to stop the server.
echo.

start "" http://localhost:8000
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
pause
