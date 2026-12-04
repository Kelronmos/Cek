@echo off
echo ==========================================================
echo SWI Independent Runtime - Running Verification & Tests (Windows)
echo ==========================================================

echo [1/3] Running Typecheck & Lint...
call npm run lint
if %ERRORLEVEL% neq 0 (
  echo Linting failed.
  exit /b %ERRORLEVEL%
)

echo [2/3] Running Unit, Integration & Offline Tests...
call npm run test
if %ERRORLEVEL% neq 0 (
  echo Tests failed.
  exit /b %ERRORLEVEL%
)

echo [3/3] Running Adversarial & Authority Boundary Tests...
call npm run test:adversarial
if %ERRORLEVEL% neq 0 (
  echo Adversarial tests failed.
  exit /b %ERRORLEVEL%
)

echo All SWI tests passed successfully.
