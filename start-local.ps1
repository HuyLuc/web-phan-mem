# ==============================================================================
# Script Khoi Dong Tron Goi He Thong Web Ban Phan Mem (Local Development)
# ==============================================================================

$root = $PSScriptRoot

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  KHOI DONG HE THONG WEB BAN PHAN MEM (STOREFRONT & LICENSE SERVER)" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Kiem tra va khoi dong Database Postgres
Write-Host "[1/4] Kiem tra Co so du lieu PostgreSQL (Docker)..." -ForegroundColor Yellow
Set-Location $root
docker compose up -d db

# 2. Chay migration neu can
Write-Host "[2/4] Kiem tra Database Schema (Alembic)..." -ForegroundColor Yellow
Set-Location "$root\backend"
& ".\.venv\Scripts\alembic.exe" upgrade head

# 3. Khoi dong Backend trong cua so rieng
Write-Host "[3/4] Khoi dong Backend FastAPI tai http://localhost:8000 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; Write-Host '--- FASTAPI BACKEND (Port 8000) ---' -ForegroundColor Green; & '.\.venv\Scripts\python.exe' -m uvicorn app.main:app --reload --port 8000"

# 4. Khoi dong Frontend trong cua so rieng
Write-Host "[4/4] Khoi dong Frontend React tai http://localhost:5173 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; Write-Host '--- VITE FRONTEND (Port 5173) ---' -ForegroundColor Cyan; npm run dev -- --open"

Write-Host ""
Write-Host "=================================================================" -ForegroundColor Green
Write-Host "  HE THONG DA KHOI DONG THANH CONG!" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Green
Write-Host ""
Write-Host "  Storefront Website : http://localhost:5173" -ForegroundColor White
Write-Host "  Backend API Docs   : http://localhost:8000/docs" -ForegroundColor White
Write-Host ""
Write-Host "  [TAI KHOAN TRAI NGHIEM]" -ForegroundColor Yellow
Write-Host "  1. Quan Tri Vien (Admin Panel):" -ForegroundColor Cyan
Write-Host "     - Email    : admin@storefront.local" -ForegroundColor White
Write-Host "     - Password : Admin@123456" -ForegroundColor White
Write-Host ""
Write-Host "  2. Khach Hang (Co san 500.000d trong vi de test Mua App / Gia han):" -ForegroundColor Cyan
Write-Host "     - Email    : khachhang@storefront.local" -ForegroundColor White
Write-Host "     - Password : Khach@123456" -ForegroundColor White
Write-Host "=================================================================" -ForegroundColor Green
