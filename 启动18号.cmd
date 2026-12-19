@echo off
setlocal
cd /d "%~dp0"
echo ============================================
echo   Tao Xian Ju - #18 Voice Ledger (local only)
echo ============================================
echo.
echo Browser: http://127.0.0.1:8720/
echo Press Ctrl+C to stop.
echo.
start "" http://127.0.0.1:8720/
node ledger_server.mjs
pause
