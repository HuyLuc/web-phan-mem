param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$python = Join-Path $root 'backend\.venv\Scripts\python.exe'
try {
    foreach ($command in @('docker', 'npm')) {
        if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { throw "Thieu $command trong PATH." }
    }
    foreach ($file in @($python, (Join-Path $root '.env'), (Join-Path $root 'frontend\node_modules\vite\bin\vite.js'))) {
        if (-not (Test-Path -LiteralPath $file)) { throw "Thieu tep/phu thuoc: $file" }
    }
    try { & docker info --format '{{.ServerVersion}}' *> $null }
    catch { throw 'Docker engine chua san sang. Hay khoi dong Docker truoc.' }
    if ($LASTEXITCODE -ne 0) { throw 'Docker engine chua san sang. Hay khoi dong Docker truoc.' }
    if ($CheckOnly) { Write-Host 'Kiem tra dieu kien local dat; chua khoi dong hay migration.'; exit 0 }
    foreach ($port in @(8001, 5173)) {
        $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $port)
        try { $listener.Start() } catch { throw "Cong $port dang duoc su dung. Khong thay doi tien trinh hien tai." }
        finally { $listener.Stop() }
    }
    Push-Location $root
    try {
        & docker compose up -d --wait --wait-timeout 60 db
        if ($LASTEXITCODE -ne 0) { throw 'Khoi dong PostgreSQL that bai; khong chay migration.' }
        Push-Location (Join-Path $root 'backend')
        try {
            & $python -m alembic upgrade head
            if ($LASTEXITCODE -ne 0) { throw 'Migration that bai; khong khoi dong ung dung.' }
        } finally { Pop-Location }
    } finally { Pop-Location }
    $backend = Start-Process -FilePath $python -ArgumentList 'run_server.py' -WorkingDirectory (Join-Path $root 'backend') -WindowStyle Hidden -PassThru
    $frontend = Start-Process -FilePath (Get-Command cmd.exe).Source -ArgumentList '/d', '/c', 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort' -WorkingDirectory (Join-Path $root 'frontend') -WindowStyle Hidden -PassThru
    Write-Host "Da gui lenh khoi dong (backend PID $($backend.Id), frontend PID $($frontend.Id))."
    Write-Host 'Can xac minh http://localhost:8001/api/v1/health va http://localhost:5173 truoc khi ket luan san sang.'
} catch {
    Write-Error $_ -ErrorAction Continue
    exit 1
}
