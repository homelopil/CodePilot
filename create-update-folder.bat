@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is required. Install Node.js 22.12 or newer.
  if /I not "%~1"=="nopause" pause
  exit /b 1
)
node "%~dp0create-update-folder.cjs"
if errorlevel 1 (
  echo ERROR: Could not create the update folder.
  if /I not "%~1"=="nopause" pause
  exit /b 1
)
if /I not "%~1"=="nopause" pause
endlocal
exit /b 0
