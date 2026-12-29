@echo off
setlocal
cd /d "%~dp0"
echo ============================================
echo CodePilot - INSTALL DEPENDENCIES
echo ============================================
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js was not found. Install Node.js 22.12 or newer from https://nodejs.org/
  pause
  exit /b 1
)
node -e "const v=process.versions.node.split('.').map(Number); if (v[0]<22 || (v[0]===22 && v[1]<12)) process.exit(1)"
if errorlevel 1 (
  echo ERROR: Node.js 22.12 or newer is required. Detected version:
  node --version
  pause
  exit /b 1
)
echo Node.js version:
node --version
echo.
echo Installing npm packages. Internet access is required.
call npm.cmd install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo ERROR: npm install failed. Check the messages above and retry setup.bat.
  pause
  exit /b 1
)
echo.
echo Dependencies installed successfully. Run run.bat to start CodePilot.
pause
endlocal
