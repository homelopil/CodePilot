@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules (
  echo ERROR: Run setup.bat first.
  pause
  exit /b 1
)
call npm.cmd run dev
if errorlevel 1 (
  echo.
  echo CodePilot exited with an error.
  pause
)
endlocal
