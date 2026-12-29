@echo off
setlocal
cd /d "%~dp0"
echo ============================================
echo CodePilot - BUILD AND PUBLISH UPDATE
echo ============================================
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js 22.12 or newer is required.
  pause
  exit /b 1
)
node -e "const v=process.versions.node.split('.').map(Number); if (v[0]<22 || (v[0]===22 && v[1]<12)) process.exit(1)"
if errorlevel 1 (
  echo ERROR: Node.js 22.12 or newer is required. Detected:
  node --version
  pause
  exit /b 1
)
if not exist node_modules (
  echo ERROR: Run prepare.bat first.
  pause
  exit /b 1
)
echo Current version:
node -p "require('./package.json').version"
echo.
echo Increase the version in package.json before publishing a new release.
set /p CONFIRM=Build and publish this version? (Y/N):
if /I not "%CONFIRM%"=="Y" exit /b 0
if exist release rmdir /s /q release
call npm.cmd run dist:win
if errorlevel 1 (
  echo ERROR: Build failed. The OneDrive update folder was not modified.
  pause
  exit /b 1
)
node "%~dp0publish-update.cjs"
if errorlevel 1 (
  echo ERROR: Could not publish update to OneDrive.
  pause
  exit /b 1
)
echo Published. Wait for OneDrive synchronization to finish.
pause
endlocal
exit /b 0
