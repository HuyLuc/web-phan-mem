$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$python = Join-Path $projectRoot 'backend\.venv\Scripts\python.exe'
try {
    if (-not (Test-Path -LiteralPath $python)) { throw 'Install backend dependencies in backend/.venv first.' }
    & $python (Join-Path $PSScriptRoot 'minio_local.py') configure
    if ($LASTEXITCODE -ne 0) { throw 'Local MinIO configuration failed.' }
    Push-Location $projectRoot
    try {
        & docker info --format '{{.ServerVersion}}'
        if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop with Linux containers, then retry.' }
        & docker compose -f docker-compose.minio.yml up -d --build --wait --wait-timeout 120
        if ($LASTEXITCODE -ne 0) { throw 'MinIO build/start failed.' }
    } finally { Pop-Location }
    & $python (Join-Path $PSScriptRoot 'minio_local.py') init
    if ($LASTEXITCODE -ne 0) { throw 'MinIO bucket initialization failed.' }
    & $python (Join-Path $PSScriptRoot 'minio_local.py') check
    if ($LASTEXITCODE -ne 0) { throw 'MinIO upload/download verification failed.' }
    Write-Host '[OK] Local MinIO is ready. Restart the backend to load its new storage settings.'
} catch {
    Write-Error $_ -ErrorAction Continue
    exit 1
}
