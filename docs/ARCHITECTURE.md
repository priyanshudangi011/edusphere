# EduSphere System Architecture & Service Boundaries

- **Owner:** Priyanshu Dangi (`priyanshudangi011`)
- **Project:** Orion LMS — Project 05 Assessment

## 1. Monorepo Layout

| Package / App | Technology | Responsibility |
| --- | --- | --- |
| `apps/web` | Next.js 15 App Router, React 19, Tailwind CSS v4, TanStack Query | Public catalog, 5 role workspaces, lesson player, quiz/assignment UI, certificate gallery/verification, AI assistant drawer |
| `apps/api` | Express.js, Node.js 22, TypeScript, BullMQ, Prisma Client | Authoritative REST API (`/api/v1`), JWT + refresh rotation, RBAC, tenant isolation, transactional learning engine, webhook verification, AI orchestration |
| `apps/api/src/worker.ts` | BullMQ Workers + PostgreSQL Outbox Poller | Asynchronous notifications, AI document chunking/re-indexing, certificate post-processing, retry & dead-letter recovery |
| `packages/database` | Prisma ORM + PostgreSQL 18 / 16 | Authoritative relational system of record, SQL migrations, CHECK constraints, deterministic embeddings, 21-course seed |
| `packages/shared` | TypeScript + Zod | Shared DTOs, request validation schemas, API success/error envelopes |
| `services/learning-ai` | Python 3.11, FastAPI, Pydantic, HTTPX, pytest | Deterministic `Decimal` grading utilities, CSV importer, cohort analytics, provider-agnostic LLM/mock client, golden eval gate, MCP tool manifest |

## 2. Service Boundary Diagram

```mermaid
flowchart LR
  User["Browser (5 Roles)"] --> Web["Next.js Web App (:3000)"]
  Web -->|HTTPS / REST + SSE| API["Express API (:4000)"]
  API -->|SQL Transactions & Row Locks| PG[("PostgreSQL (:5432/5433)")]
  API -->|Queues & Rate Limits| Redis[("Redis (:6379)")]
  API -->|HMAC-SHA256 Signed HTTP| PyAI["FastAPI Learning & AI (:8000)"]
  Worker["BullMQ / Outbox Worker"] --> PG
  Worker --> Redis
  PyAI -->|OpenAI-Compatible or Mock| LLM["LLM Provider / Mock"]
```

## 3. Authoritative Ownership & ORM Selection

- **PostgreSQL + Prisma ORM** was chosen for `packages/database` because Prisma provides typed query compilation, deterministic SQL migrations (`prisma migrate deploy`), raw SQL `SELECT ... FOR UPDATE` row-locking inside `prisma.$transaction`, and strong relational integrity across 34 models.
- **Express owns business state and authorization**: enrollments, lesson progress, attempt counters, authoritative grades, grade revisions, certificates, payment confirmation, and human approval records are mutated exclusively by Express inside PostgreSQL transactions.
- **FastAPI owns bounded computation and AI processing**: deterministic `Decimal` grading helpers, cohort risk analytics, golden evaluation execution, and grounded LLM/mock generation. FastAPI holds **zero** direct database write credentials to alter grades, unlock lessons, or issue certificates.
