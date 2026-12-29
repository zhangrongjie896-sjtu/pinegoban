@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0.." || exit /b 1
set "NODE_PACKAGE=node-v24.18.0-win-x64"
set "NODE_SHA256=0ae68406b42d7725661da979b1403ec9926da205c6770827f33aac9d8f26e821"
set "NODE_DIR=%CD%\.runtime\%NODE_PACKAGE%"
if exist "%NODE_DIR%\node.exe" set "PATH=%NODE_DIR%;%PATH%"
node.exe -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(process.arch==='x64' && (a>22||a===22&&b>=13)?0:1)" >nul 2>&1
if errorlevel 1 goto portable
if "%~1"=="stop" goto run
if "%~1"=="install" goto run
where.exe npm.cmd >nul 2>&1
if not errorlevel 1 goto run

:portable
if "%~1"=="stop" (
  echo Node.js not found. Start PineGoban first.
  exit /b 1
)
if not exist ".runtime" mkdir ".runtime"
set "NODE_ZIP=%CD%\.runtime\%NODE_PACKAGE%.zip"
if exist "%NODE_ZIP%" (
  call :checknode
  if not errorlevel 1 goto extract
)
echo [PineGoban] Downloading portable Node.js for Windows x64...
"%SystemRoot%\System32\curl.exe" -q --fail --location --proto "=https" --proto-redir "=https" --retry 2 --connect-timeout 15 --max-time 300 --progress-bar --output "%NODE_ZIP%" "https://nodejs.org/dist/v24.18.0/%NODE_PACKAGE%.zip"
if errorlevel 1 goto failed
call :checknode
if errorlevel 1 goto failed
:extract
"%SystemRoot%\System32\tar.exe" -xf ".runtime\%NODE_PACKAGE%.zip" -C ".runtime"
if errorlevel 1 goto failed
del /q "%NODE_ZIP%"
set "PATH=%NODE_DIR%;%PATH%"

:run
if "%~1"=="stop" (
  node.exe scripts\launch.js --stop
  if errorlevel 1 exit /b 1
  exit /b 0
)
if "%~1"=="install" (
  node.exe scripts\install-katago.js
  if errorlevel 1 exit /b 1
  exit /b 0
)
rem Check this copy against its lockfile, even if the parent has node_modules.
node.exe -e "for(const [path,pkg] of Object.entries(require('./package-lock.json').packages))if(path && !pkg.optional && require('./'+path+'/package.json').version!==pkg.version)process.exit(1)" >nul 2>&1
if errorlevel 1 (
  echo [PineGoban] Installing application dependencies...
  call npm.cmd ci --prefer-offline --ignore-scripts --no-audit --no-fund --no-update-notifier
  if errorlevel 1 goto failed
)
set "PINEGOBAN_KATAGO_READY="
node.exe scripts\install-katago.js
if errorlevel 1 (
  echo [PineGoban] Starting without automatic KataGo setup. Run the installer again to retry.
) else (
  set "PINEGOBAN_KATAGO_READY=1"
)
if "%~2"=="--no-browser" (
  node.exe scripts\launch.js --no-browser
) else (
  node.exe scripts\launch.js
)
if errorlevel 1 exit /b 1
exit /b 0

:checknode
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $f=[IO.File]::OpenRead($env:NODE_ZIP); try { $sum=[Security.Cryptography.SHA256]::Create().ComputeHash($f); if ([BitConverter]::ToString($sum).Replace('-','') -ne $env:NODE_SHA256) {throw 'Node.js SHA256 mismatch'} } finally { $f.Dispose() }"
exit /b %errorlevel%

:failed
echo [PineGoban] Setup failed. Check your network and write access, then retry.
exit /b 1
