@echo off
setlocal
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo ==================================================
echo   TelePhotos - Full Production Launcher
echo ==================================================

echo [1/4] Checking and freeing ports 8000 and 3000...
powershell -NoProfile -Command "foreach ($p in 8000,3000) { Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } }"

if not exist "%ROOT%\backend\.venv\Scripts\uvicorn.exe" (
    echo [ERROR] Backend virtualenv not found at "%ROOT%\backend\.venv".
    echo Please run: cd backend ^&^& python -m venv .venv ^&^& .\.venv\Scripts\pip.exe install -r requirements.txt
    pause
    exit /b 1
)

if /i "%~1"=="--build" goto :do_build
if not exist "%ROOT%\frontend\.next" goto :do_build
goto :start_services

:do_build
echo [2/4] Building Frontend (Next.js)...
pushd "%ROOT%\frontend"
if not exist "node_modules" call npm install
call npm run build
if errorlevel 1 (
    popd
    echo [ERROR] Frontend build failed.
    pause
    exit /b 1
)
popd

:start_services
echo [3/4] Starting Backend (port 8000)...
start "TelePhotos Backend" cmd /k "cd /d "%ROOT%\backend" && .\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000"

echo [4/4] Starting Frontend (port 3000)...
start "TelePhotos Frontend" cmd /k "cd /d "%ROOT%\frontend" && npm run start"

timeout /t 3 /nobreak >nul
start "" "http://localhost:3000"

echo.
echo TelePhotos is running!
echo   - Frontend: http://localhost:3000
echo   - Backend:  http://127.0.0.1:8000
echo Tip: Run "run_full.bat --build" whenever you want to rebuild Frontend.
pause
