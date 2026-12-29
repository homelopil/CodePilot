@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules (
  echo ERROR: Run setup.bat first.
  pause
  exit /b 1
)
echo Building CodePilot for Windows...
call npm.cmd run dist:win
if errorlevel 1 (
  echo.
  echo ERROR: Build failed. The release folder may not have been created.
  pause
  exit /b 1
)
echo.
echo Build completed. Check the release folder next to this file.
pause
endlocal
