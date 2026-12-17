# EduSphere Automated Test & Verification Results

All suites below were executed locally against real code, real PostgreSQL 18 (`127.0.0.1:5433`), FastAPI (`127.0.0.1:8000`), Express API (`127.0.0.1:4000`), and Next.js (`127.0.0.1:3000`).

| Suite | Runner | Scope | Result |
| --- | --- | --- | --- |
| `packages/shared` | Vitest (`npm run test:shared`) | Zod registration, course, attempt, rubric contracts | **3 / 3 PASSED** |
| `apps/web` unit | Vitest + RTL (`npm run test:web`) | Login page & 5-role synthetic switcher | **1 / 1 PASSED** |
| `services/learning-ai` | `python -m pytest -v` | Decimal MCQ grading, rubric bounds, CSV malformed/duplicate detection, FastAPI health, HMAC S2S auth, Golden AI Eval gate (7/7), Agent safety | **9 / 9 PASSED** |
| `apps/api` integration | Vitest + Supertest + PostgreSQL (`npm run test:api`) | Refresh reuse detection, paid enrollment + HMAC webhooks, prerequisite bypass, 5-way concurrent attempt limits, assessor rubric + grade revision, cross-tenant isolation, path traversal, AI refusal + kill switch + approval ownership, course lifecycle + concurrent certificate idempotency | **8 / 8 PASSED** |
| `apps/web` E2E | Playwright Chromium (`npm run test:e2e`) | Public catalog (desktop & mobile), Learner (dashboard, AI drawer, lesson player, certificate verify), Instructor, Course Author, Assessor, Admin | **6 / 6 PASSED** |
| CLI Benchmark | `python -m edusphere_ai.cli benchmark --iterations 500` | 500 x 20-question MCQ attempts | **34.45 ms (14,512.5 attempts/sec)** |
| Backup & Restore | `scripts/backup-db.ps1` + `scripts/restore-db.ps1` | `pg_dump` -> `pg_restore` into `edusphere_restore_test` | **Restored 21/21 Course rows** |
| Incident Drills | `scripts/verify-incidents.mjs` | AI Kill Switch (`503` AI / `200` Catalog), Prompt Rollback (`v2.0.0` -> `v1.0.0`), Recovery (`200`) | **3 / 3 VERIFIED** |
| Typecheck & Lint | `npm run typecheck`, `npm run lint`, `npm run build` | All TypeScript packages + Next.js production build | **0 Errors** |
