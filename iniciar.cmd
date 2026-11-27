@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instala Node.js para ejecutar el proyecto.
  pause
  exit /b 1
)
if not exist "node_modules\http-server\bin\http-server" (
  call npm.cmd ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo Abre http://localhost:8080 en Chrome o Edge.
echo Para detener el servidor presiona Ctrl+C.
call npm.cmd start
pause
