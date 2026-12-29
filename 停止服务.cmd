@echo off
cd /d "%~dp0"
node launch.js --stop
if errorlevel 1 pause
