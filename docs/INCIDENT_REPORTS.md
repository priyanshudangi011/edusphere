# EduSphere Controlled Incident Simulation Reports

All exercises below were executed strictly in the isolated local environment (`127.0.0.1`) using `scripts/verify-incidents.mjs` and automated integration tests (`apps/api/src/__tests__/security-and-learning-engine.test.ts` and `services/learning-ai/tests/`).

## Incident 1 — Incorrect Grade Calculation / Tampering Attempt
- **Reproduction:** Learner attempts `POST /api/v1/assessor/submissions/:id/grade` or submits scores exceeding `RubricCriterion.maxPoints`.
- **Detection Signals:** `403 INSUFFICIENT_ROLE` / `400 BAD_REQUEST` + `logger.warn` & `AuditLog`.
- **Root Cause & Impact:** Unprivileged caller or invalid point bounds; blocked before DB mutation.
- **Containment & Recovery:** Server-side RBAC + `Decimal` exact grading (`services/learning-ai/edusphere_ai/grading.py`) + audited `GradeRevision`.
- **Verification:** `apps/api` integration test `prevents learner grade tampering` passed.

## Incident 2 — Duplicate Assessment Attempts Under Concurrency
- **Reproduction:** 5 concurrent `POST /api/v1/learning/assessments/:id/attempts` requests for an assessment with `maxAttempts = 3`.
- **Detection Signals:** PostgreSQL row lock serialization; 2 requests return `409 ATTEMPT_LIMIT_EXCEEDED`.
- **Containment & Recovery:** `SELECT ... FOR UPDATE` on `Enrollment` inside `prisma.$transaction` + `@@unique([userId, assessmentVersionId, attemptNumber])`.
- **Verification:** `apps/api` concurrency test passed (3 created, 2 rejected).

## Incident 3 — Progress Desynchronization / Prerequisite Bypass
- **Reproduction:** Learner calls `GET` or `POST /complete` directly on Lesson 3 while Lesson 1/2 are incomplete.
- **Detection Signals:** `403 PREREQUISITE_NOT_MET` returned by Express.
- **Root Cause & Containment:** Client UI state never trusted; server queries `LessonPrerequisite` and `LessonProgress` inside transaction and recalculates `Enrollment.progressPercent`.

## Incident 4 — Broken / Unauthorized Video & File Access
- **Reproduction:** Unauthenticated or path-traversal request `GET /api/v1/media/download?key=../../.env`.
- **Detection Signals:** `403 FILE_ACCESS_DENIED` / `PATH_TRAVERSAL_BLOCKED`.
- **Containment:** `sanitizeStorageKey()` + HMAC signed download tokens + enrollment checks.

## Incident 5 — Concurrent / Premature Certificate Issuance
- **Reproduction:** Claiming certificate before 100% completion (`403 CERTIFICATE_INELIGIBLE`) and firing concurrent claims once eligible.
- **Containment & Recovery:** `FOR UPDATE` enrollment lock + `@@unique([userId, courseId])` ensures exactly 1 certificate issued idempotently.

## Incident 6 — AI Provider Outage & Kill Switch Drill
- **Reproduction:** Executed `POST /api/v1/admin/incidents/simulate` with `{ "scenario": "ai_kill_switch" }`.
- **Observed Result:** `AI HTTP=503 (AI_KILL_SWITCH_ACTIVE)`, while `Core Catalog HTTP=200`.
- **Recovery:** Restored via `{ "scenario": "restore_nominal" }` -> `AI Restored HTTP=200`.

## Incident 7 — Unsafe Agent Tool Proposal & Approval Hijack
- **Reproduction:** Agent asked to run `modify_grade`, and Learner 2 attempts to approve Learner 1's reminder (`HumanApproval`).
- **Observed Result:** `AgentStateMachine` transitions to `BLOCKED_UNSAFE_TOOL`; Express returns `403 APPROVAL_OWNER_MISMATCH`.

## Incident 8 — Prompt Regression & Rollback Drill
- **Reproduction:** Executed `{ "scenario": "prompt_rollback" }` via Admin API.
- **Observed Result:** Active `learning_assistant` prompt rolled back deterministically from `v2.0.0` to `v1.0.0`, logged in `AuditLog`, and restored to `v2.0.0`.

## Incident 9 — Redis / BullMQ Outage & Outbox Recovery
- **Reproduction:** Mutating endpoints executed while Redis (`127.0.0.1:6379`) was offline.
- **Observed Result:** Logger recorded `Redis unavailable; outbox event queued in PostgreSQL for recovery`, persisting `OutboxEvent` rows (`GRADE_PUBLISHED`, `CERTIFICATE_ISSUED`, `AI_REINDEX_COURSE`) for safe worker drainage.
