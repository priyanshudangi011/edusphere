# EduSphere Deployment & Observability Guide

## 1. Live Isolated Cloud Deployment (Render + Neon + Upstash)
- **Web Frontend:** https://edusphere-web-x409.onrender.com (`edusphere-web-x409`, Render Free Docker Web Service, Singapore)
- **Express API:** https://edusphere-api-x409.onrender.com/api/v1 (`edusphere-api-x409`, Render Free Docker Web Service, Singapore)
- **FastAPI AI Service:** https://edusphere-learning-ai-x409.onrender.com (`edusphere-learning-ai-x409`, Render Free Docker Web Service, Singapore; `/internal/*` guarded by HMAC `SERVICE_TO_SERVICE_SECRET`)
- **Authoritative PostgreSQL:** Isolated **Neon Free-Tier PostgreSQL** (`ap-southeast-1`, SSL required, 2 Prisma migrations applied, 21 courses across 2 tenants seeded)
- **Redis & BullMQ:** Isolated **Upstash Free-Tier Redis** (`rediss://` TLS enabled, `noeviction`, BullMQ `verify-upstash-1` & live queue metrics verified, low-command embedded worker + 30s PostgreSQL advisory-lock outbox poller)
- **Isolation Confirmed:** Existing `worksphere-1` services on Render and `marketsphere` on Railway were untouched. No paid plans were purchased.

## 2. Production Security & Worker Hardening
- **Privileged Account Protection:** `apps/web/src/app/login/page.tsx` disables the 1-click synthetic role switcher when `NODE_ENV === 'production'` unless `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER=true` is explicitly set. `packages/database/src/seed.ts` accepts `SEED_ADMIN_PASSWORD` for privileged accounts.
- **Distributed Single-Leader Outbox Alternative:** When hosting free-tier limits restrict a separate `worker` service, setting `ENABLE_EMBEDDED_OUTBOX_POLLER=true` on `apps/api` activates a PostgreSQL advisory-lock (`pg_try_advisory_lock(88442211)`) leader poller inside `apps/api/src/server.ts`.

## 3. Deployment Architecture (`render.yaml` / Railway)
- **Web (`apps/web`)**: Next.js 15 server (`apps/web/Dockerfile`), public HTTPS origin, `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER=false`.
- **API (`apps/api`)**: Express REST service (`apps/api/Dockerfile`), runs `prisma migrate deploy` + idempotent seed on boot via `apps/api/start-prod.sh`.
- **FastAPI (`services/learning-ai`)**: Internal/authenticated service (`services/learning-ai/Dockerfile`) guarded by `SERVICE_TO_SERVICE_SECRET` HMAC headers.
- **PostgreSQL & Redis**: Private internal network only — never bound publicly.

## 4. Observability & Alert Thresholds
- Structured JSON logs with correlation `X-Request-Id` and automatic redaction of tokens/passwords/answer keys.
- Health & Readiness: `GET /api/v1/health` (checks PostgreSQL + Redis), `GET /health` & `GET /ready` on FastAPI.
- AI Metrics tracked in PostgreSQL `AiUsageRecord`: total requests, average latency ms, fallback count, estimated cost USD.
- Recommended Alert Thresholds: API 5xx rate > 2%, AI fallback rate > 15%, AI p95 latency > 5000ms, `OutboxEvent` `FAILED` count > 0.
