# EduSphere Backup, Restore & Disaster Recovery Runbook

## 1. Automated PostgreSQL Backup (`pg_dump`)
Run `scripts/backup-db.ps1` to generate a compressed PostgreSQL custom-format archive:
```powershell
./scripts/backup-db.ps1 -OutFile .\backups\edusphere_manual.dump
```

## 2. Database Restore (`pg_restore`)
```powershell
./scripts/restore-db.ps1 -DumpFile .\backups\edusphere_manual.dump
```

## 3. Verification Procedure
After restore:
1. Check table counts (`User`, `Course`, `Enrollment`, `Certificate`, `AuditLog`).
2. Run `node scripts/smoke-test.mjs`.
3. Verify certificate hash continuity via `/api/v1/learning/certificates/verify/EDU-ORION-2026-0001`.
