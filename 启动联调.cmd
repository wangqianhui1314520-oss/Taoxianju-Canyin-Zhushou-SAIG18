@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 22+ and retry. & pause & exit /b 1)
if not defined MARKYIN_API_KEY if not exist "%LOCALAPPDATA%\SAIG\Taoxianju\markyin.dpapi" (
  powershell.exe -NoProfile -File backend\configure.ps1
  if errorlevel 1 (pause & exit /b 1)
)
echo Open http://127.0.0.1:8717/ after the server starts. Press Ctrl+C to stop.
node backend\server.mjs
if errorlevel 1 pause
