@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  where python >nul 2>nul
  if errorlevel 1 (
    echo Community Match requiere Python 3.12 o superior.
    pause
    exit /b 1
  )
  python -m venv .venv || exit /b 1
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || exit /b 1
)
if not defined CM_DATABASE_URL if not defined DATABASE_URL (
  ".venv\Scripts\python.exe" manage.py migrate || exit /b 1
)
echo Abre http://127.0.0.1:4173 en tu navegador.
".venv\Scripts\python.exe" manage.py runserver 127.0.0.1:4173
if errorlevel 1 pause
