@echo off
echo ==========================================================
echo SWI Independent Runtime - Installing Dependencies (Windows)
echo ==========================================================

where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
  echo Error: Node.js is required but not installed.
  exit /b 1
)

where npm >nul 2>nul
if %ERRORLEVEL% neq 0 (
  echo Error: npm is required but not installed.
  exit /b 1
)

call npm install
if %ERRORLEVEL% neq 0 (
  echo Installation failed.
  exit /b %ERRORLEVEL%
)

echo Dependencies successfully installed.
