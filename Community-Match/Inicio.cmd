@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Community Match requiere Node.js 18 o superior.
  pause
  exit /b 1
)
node server.cjs --open
if errorlevel 1 pause
