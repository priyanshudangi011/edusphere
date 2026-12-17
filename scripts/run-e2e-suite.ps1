$ErrorActionPreference = "Stop"
$Root = "C:\Users\priyanshu\.gemini\antigravity\scratch\EduSphere"
Set-Location $Root

$env:DATABASE_URL = "postgresql://edusphere:edusphere_dev_password@127.0.0.1:5433/edusphere?schema=public"
$env:API_PORT = "4000"
$env:LEARNING_AI_URL = "http://127.0.0.1:8000"
$env:SERVICE_TO_SERVICE_SECRET = "edusphere-local-s2s-hmac-secret"
$env:AI_PROVIDER = "mock"
$env:NEXT_PUBLIC_API_URL = "http://localhost:4000/api/v1"

$pgCtl = "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe"
$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"

Write-Host "==> Starting isolated PostgreSQL 18 on port 5433..." -ForegroundColor Cyan
& $pgCtl -D ".pgdata" -l ".pgdata\postgres.log" -o "-p 5433" start
Start-Sleep -Seconds 2

$aiProc = $null
$apiProc = $null
$workerProc = $null
$webProc = $null

try {
  Write-Host "==> Starting FastAPI service (:8000)..." -ForegroundColor Cyan
  $aiProc = Start-Process -FilePath "python" -ArgumentList "-m", "uvicorn", "edusphere_ai.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory "$Root\services\learning-ai" -PassThru -WindowStyle Hidden

  Write-Host "==> Starting Express API (:4000) & Worker..." -ForegroundColor Cyan
  $apiProc = Start-Process -FilePath "node" -ArgumentList "apps/api/dist/server.js" -WorkingDirectory $Root -PassThru -WindowStyle Hidden
  $workerProc = Start-Process -FilePath "node" -ArgumentList "apps/api/dist/worker.js" -WorkingDirectory $Root -PassThru -WindowStyle Hidden

  Write-Host "==> Starting Next.js Web Server (:3000)..." -ForegroundColor Cyan
  $webProc = Start-Process -FilePath "npm.cmd" -ArgumentList "run", "start", "--workspace=apps/web" -WorkingDirectory $Root -PassThru -WindowStyle Hidden

  # Wait for all endpoints
  $deadline = (Get-Date).AddSeconds(45)
  while ((Get-Date) -lt $deadline) {
    try {
      $r1 = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:8000/health" -TimeoutSec 2
      $r2 = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:4000/api/v1/health" -TimeoutSec 2
      $r3 = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:3000/" -TimeoutSec 2
      if ($r1.StatusCode -eq 200 -and $r2.StatusCode -eq 200 -and $r3.StatusCode -eq 200) {
        break
      }
    } catch {
      Start-Sleep -Seconds 1
    }
  }

  Write-Host "==> Running smoke-test.mjs..." -ForegroundColor Cyan
  node scripts/smoke-test.mjs
  if ($LASTEXITCODE -ne 0) { throw "Smoke test failed" }

  Write-Host "==> Running Playwright E2E 5-role journeys & capturing screenshots..." -ForegroundColor Cyan
  npm run test:e2e
  if ($LASTEXITCODE -ne 0) { throw "Playwright E2E tests failed" }

  Write-Host "==> Running Backup & Restore verification..." -ForegroundColor Cyan
  & "$Root\scripts\backup-db.ps1" -OutFile "$Root\backups\edusphere_verified.dump" -DatabaseUrl $env:DATABASE_URL
  & $psql -h 127.0.0.1 -p 5433 -U edusphere -d postgres -c "DROP DATABASE IF EXISTS edusphere_restore_test;"
  & $psql -h 127.0.0.1 -p 5433 -U edusphere -d postgres -c "CREATE DATABASE edusphere_restore_test;"
  & "$Root\scripts\restore-db.ps1" -DumpFile "$Root\backups\edusphere_verified.dump" -DatabaseUrl "postgresql://edusphere:edusphere_dev_password@127.0.0.1:5433/edusphere_restore_test"
  $restoredCourses = & $psql -h 127.0.0.1 -p 5433 -U edusphere -d edusphere_restore_test -t -A -c 'SELECT COUNT(*) FROM \"Course\";'
  Write-Host "Restored database Course count: $restoredCourses" -ForegroundColor Green
  & $psql -h 127.0.0.1 -p 5433 -U edusphere -d postgres -c "DROP DATABASE IF EXISTS edusphere_restore_test;"
}
finally {
  Write-Host "==> Shutting down services cleanly..." -ForegroundColor Cyan
  foreach ($p in @($webProc, $workerProc, $apiProc, $aiProc)) {
    if ($p -and -not $p.HasExited) {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    }
  }
  & $pgCtl -D ".pgdata" stop
}
