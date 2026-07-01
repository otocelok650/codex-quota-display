@echo off
cd /d "%~dp0"
if not exist .server.pid (
  echo No background server pid file found.
  pause
  exit /b 0
)
set /p PID=<.server.pid
powershell -NoProfile -Command "Stop-Process -Id %PID% -ErrorAction SilentlyContinue"
del .server.pid
echo Stopped background server %PID%.
pause
