@echo off
cd /d "%~dp0" || exit /b 1
call scripts\windows.cmd install
if errorlevel 1 (
  pause
  exit /b 1
)
echo KataGo OK
