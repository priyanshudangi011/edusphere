# EduSphere PostgreSQL Backup Utility
param(
  [string]$PgBinDir = "C:\Program Files\PostgreSQL\18\bin",
  [string]$DatabaseUrl = $env:DATABASE_URL,
  [string]$OutFile = ".\backups\edusphere_$(Get-Date -Format 'yyyyMMdd_HHmmss').dump"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path (Split-Path $OutFile) | Out-Null

if (-not $DatabaseUrl) {
  $DatabaseUrl = "postgresql://edusphere:edusphere_dev_password@127.0.0.1:5433/edusphere"
}
$DatabaseUrl = $DatabaseUrl -replace '\?schema=[^&]+', ''

$pgDump = Join-Path $PgBinDir "pg_dump.exe"
& $pgDump -Fc -f $OutFile $DatabaseUrl
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE" }
Write-Host "Backup written to $OutFile" -ForegroundColor Green
