# EduSphere Deployment & Observability Guide

## 1. Isolated Cloud Deployment Blueprint (Render / Railway)
- **Web (`apps/web`)**: Next.js 15 server (`npm run build --workspace=apps/web` / `npm run start --workspace=apps/web`), public HTTPS origin.
- **API (`apps/api`)**: Express REST service (`npm run build --workspace=apps/api` / `node apps/api/dist/server.js`), CORS restricted to public frontend origin.
- **Worker (`apps/api/dist/worker.js`)**: BullMQ + PostgreSQL Outbox worker; if hosting free-tier limits restrict a separate worker dyno, Express persists all events to PostgreSQL `OutboxEvent`, and a single scheduled/in-process leader poller drains `OutboxEvent` safely with `SELECT ... FOR UPDATE SKIP LOCKED`.
- **FastAPI (`services/learning-ai`)**: Private internal service (`uvicorn edusphere_ai.main:app`), authenticated via `SERVICE_TO_SERVICE_SECRET` HMAC headers.
- **PostgreSQL & Redis**: Private internal network only — never bound to public internet.

## 2. Render Blueprint (`render.yaml` compatible)
Environment variables required:
- `DATABASE_URL` (private Postgres connection string)
- `REDIS_URL` (private Redis connection string)
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `SERVICE_TO_SERVICE_SECRET`, `PAYMENT_WEBHOOK_SECRET`
- `CORS_ORIGINS`, `NEXT_PUBLIC_API_URL`, `LEARNING_AI_URL`
- `AI_PROVIDER=mock` (or `openai` with `OPENAI_API_KEY`)

## 3. Observability & Alert Thresholds
- Structured JSON logs with correlation `X-Request-Id` and automatic redaction of tokens/passwords/answer keys.
- Health & Readiness: `GET /api/v1/health` (checks PostgreSQL + Redis), `GET /health` & `GET /ready` on FastAPI.
- AI Metrics tracked in PostgreSQL `AiUsageRecord`: total requests, average latency ms, fallback count, estimated cost USD.
- Recommended Alert Thresholds: API 5xx rate > 2%, AI fallback rate > 15%, AI p95 latency > 5000ms, `OutboxEvent` `FAILED` count > 0.
