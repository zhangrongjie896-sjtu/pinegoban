@echo off
cd /d "%~dp0" || exit /b 1
call scripts\windows.cmd stop
if errorlevel 1 (
  pause
  exit /b 1
)
