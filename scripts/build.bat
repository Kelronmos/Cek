@echo off
echo ==========================================================
echo SWI Independent Runtime - Building Application (Windows)
echo ==========================================================

call npm run build
if %ERRORLEVEL% neq 0 (
  echo Build failed.
  exit /b %ERRORLEVEL%
)

echo Build complete. Distribution files located in .\dist
