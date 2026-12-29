@echo off
setlocal
cd /d "%~dp0"
echo ============================================
echo CodePilot - PREPARATION
echo ============================================
call "%~dp0create-update-folder.bat" nopause
if errorlevel 1 exit /b 1
call "%~dp0setup.bat"
if errorlevel 1 exit /b 1
echo.
echo Setup finished. Start the app with run.bat.
pause
endlocal
exit /b 0
