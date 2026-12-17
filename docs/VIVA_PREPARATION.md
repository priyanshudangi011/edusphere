# EduSphere Viva & Technical Defense Preparation

## 1. Why did you split Express and FastAPI instead of putting everything in one backend?
Express + Prisma owns **authoritative state, authentication, RBAC, and transactional invariants** (PostgreSQL `FOR UPDATE` locks, grades, certificates). FastAPI owns **bounded Python computation, Decimal grading verification, cohort analytics, and AI orchestration/evaluation**. FastAPI cannot independently modify grades or certificates, preventing AI or analytics bugs from corrupting academic records.

## 2. How do you prevent race conditions on assessment attempt limits and certificates?
In `POST /api/v1/learning/assessments/:id/attempts`, Express opens a PostgreSQL transaction and acquires a row-level lock (`SELECT ... FOR UPDATE`) on the learner's `Enrollment` row before counting existing `AssessmentAttempt` rows. Combined with `@@unique([userId, assessmentVersionId, attemptNumber])`, concurrent requests serialize safely and excess attempts receive `409 ATTEMPT_LIMIT_EXCEEDED`. Certificate issuance uses the same `FOR UPDATE` enrollment lock plus `@@unique([userId, courseId])`.

## 3. How does EduSphere protect against prompt injection and AI agent overreach?
1. Query-level guardrails block prompt injection and answer-key exfiltration requests (`403`/refusal).
2. Retrieved chunks are filtered strictly by `organizationId`, `status = 'ACTIVE'`, `allowedRoles`, and course scope, then sanitized and labeled as untrusted reference data.
3. Write-capable agent actions (`schedule_approved_reminder`) require an explicit `HumanApproval` record bound by `userId`, `expiresAt`, `idempotencyKey`, and canonical SHA-256 `actionHash` — and unsafe tools (`modify_grade`, `unlock_lesson`, `issue_certificate`) are hard-blocked.

## 4. What happens if Redis or the AI provider goes down?
- **Redis outage**: BullMQ enqueue catches connection failure and preserves the event in PostgreSQL `OutboxEvent` (`PENDING`). When Redis or the outbox poller runs, events recover without data loss.
- **AI outage / Kill switch**: Toggling `ai_assistant_enabled = false` returns `503 AI_KILL_SWITCH_ACTIVE` on AI endpoints while enrollments, lessons, quizzes, grading, and certificates remain 100% functional.
