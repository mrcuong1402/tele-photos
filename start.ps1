# Start both TelePhotos Backend (port 8000) and Frontend (port 3000)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting TelePhotos Backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000"

Write-Host "Starting TelePhotos Frontend on http://localhost:3000 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm run dev"
