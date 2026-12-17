# EduSphere PostgreSQL Restore Utility
param(
  [Parameter(Mandatory=$true)][string]$DumpFile,
  [string]$PgBinDir = "C:\Program Files\PostgreSQL\18\bin",
  [string]$DatabaseUrl = $env:DATABASE_URL
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $DumpFile)) { throw "Dump file not found: $DumpFile" }
if (-not $DatabaseUrl) {
  $DatabaseUrl = "postgresql://edusphere:edusphere_dev_password@127.0.0.1:5433/edusphere"
}
$DatabaseUrl = $DatabaseUrl -replace '\?schema=[^&]+', ''

$pgRestore = Join-Path $PgBinDir "pg_restore.exe"
& $pgRestore --clean --if-exists --no-owner -d $DatabaseUrl $DumpFile
if ($LASTEXITCODE -ne 0) { throw "pg_restore exited with $LASTEXITCODE" }
Write-Host "Database restored cleanly from $DumpFile" -ForegroundColor Green
