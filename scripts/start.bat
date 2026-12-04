@echo off
echo ==========================================================
echo SWI Independent Application Server (Windows)
echo ==========================================================

if "%PORT%"=="" set PORT=3000
if "%HOST%"=="" set HOST=0.0.0.0

echo Starting server on http://%HOST%:%PORT%
call npm run dev
