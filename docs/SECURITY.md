# EduSphere Security & Authorization Controls

## 1. Authentication & Session Security
- Passwords hashed with `bcryptjs` (salt rounds: 10).
- Short-lived JWT access tokens (`15m`), paired with cryptographically random refresh tokens hashed with SHA-256 (`RefreshSession.tokenHash`) in PostgreSQL.
- **Refresh Token Rotation & Reuse Detection**: Each `/auth/refresh` call rotates the refresh token and marks the previous row `revokedAt`. Presenting an already-revoked refresh token immediately revokes all active sessions sharing that `familyId` and writes an `AUTH_REFRESH_REUSE_DETECTED` audit record.
- **HttpOnly Cookies + Double-Submit CSRF**: `edusphere_access` and `edusphere_refresh` cookies are `HttpOnly; SameSite=Lax`; cookie-authenticated mutating requests require matching `X-CSRF-Token` header and `edusphere_csrf` cookie via constant-time comparison.

## 2. Server-Side RBAC & Tenant Isolation
- Every protected route resolves active `Membership` from PostgreSQL and enforces `requireRole(...)` on the server.
- All queries filter by `organizationId = req.auth.organizationId`. Cross-tenant course lookups and AI retrievals (tested between `orion-academy` and `vertex-institute`) are rejected (`404` / `403`).

## 3. Critical Learning Engine Invariants
- **Sequential Prerequisites**: `GET /learning/lessons/:lessonId` and `POST /learning/lessons/:lessonId/complete` verify `LessonPrerequisite` completion in PostgreSQL, returning `403 PREREQUISITE_NOT_MET` on direct API bypass attempts.
- **Concurrency-Safe Attempt Limits**: `POST /learning/assessments/:id/attempts` locks the learner's `Enrollment` row with `SELECT ... FOR UPDATE` inside a PostgreSQL transaction before counting attempts and assigning `attemptNumber`.
- **Server Clock & Answer Key Protection**: `GET /learning/assessments/:id` strips `isCorrect` and `explanation`. `POST /learning/attempts/:id/submit` checks `now <= expiresAt` using database/server UTC time.
- **Grades & Certificates**: Learners are blocked (`403`) from grading/revising endpoints. Certificate issuance recalculates 100% lesson completion and passing assessments inside a locked transaction (`FOR UPDATE`), issuing idempotently via `@@unique([userId, courseId])`.
- **Paid Enrollment**: Requires a verified `PaymentTransaction` with `status = SUCCEEDED` confirmed by an HMAC-SHA256 signed webhook deduplicated via `WebhookEvent`.

## 4. File Access & Logging Hygiene
- Uploaded/downloaded keys pass `sanitizeStorageKey()` preventing `..` and null-byte path traversal; downloads verify HMAC signed tokens or course enrollment.
- `apps/api/src/lib/logger.ts` redacts `password`, `token`, `secret`, `authorization`, `cookie`, and `isCorrect`.
