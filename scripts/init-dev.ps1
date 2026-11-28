$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$envPath = Join-Path $projectRoot '.env'
if (Test-Path -LiteralPath $envPath) {
    throw 'A local .env already exists. Use the existing configuration.'
}
function New-LocalSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}
$databasePassword = New-LocalSecret
$config = [IO.File]::ReadAllText((Join-Path $projectRoot '.env.example'))
$config = $config.Replace('POSTGRES_PASSWORD=', "POSTGRES_PASSWORD=$databasePassword")
$config = $config.Replace('DATABASE_URL=', "DATABASE_URL=postgresql+asyncpg://storefront:${databasePassword}@127.0.0.1:5432/storefront")
$config = $config.Replace('JWT_SECRET_KEY=', ('JWT_SECRET_KEY=' + (New-LocalSecret)))
[IO.File]::WriteAllText($envPath, $config)
Write-Host 'Created .env for local development.'
