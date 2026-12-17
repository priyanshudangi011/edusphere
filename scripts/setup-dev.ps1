# EduSphere Windows Local Setup & Verification Script
$ErrorActionPreference = "Stop"

Write-Host "==> Preparing EduSphere environment..." -ForegroundColor Cyan
if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Created .env from .env.example"
}

Write-Host "==> Generating Prisma client..." -ForegroundColor Cyan
npm run db:generate

Write-Host "==> Applying PostgreSQL migrations..." -ForegroundColor Cyan
npx prisma migrate deploy --schema=packages/database/prisma/schema.prisma

Write-Host "==> Seeding 20+ courses, 5 roles, prompts, and AI documents..." -ForegroundColor Cyan
npm run db:seed

Write-Host "==> Setup complete." -ForegroundColor Green
