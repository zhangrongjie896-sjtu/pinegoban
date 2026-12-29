@echo off
cd /d "%~dp0"
if not exist node_modules\express\package.json (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 goto fail
)
node scripts\launch.js
if errorlevel 1 goto fail
exit /b
:fail
pause
