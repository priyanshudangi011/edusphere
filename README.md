# EduSphere — Enterprise Learning Management System (Project 05)

**Owner:** Priyanshu Dangi (`priyanshudangi011`)  
**GitHub Repository:** https://github.com/priyanshudangi011/edusphere  
**Live Website:** https://edusphere-web-x409.onrender.com  
**Live Express API:** https://edusphere-api-x409.onrender.com/api/v1/health  
**Live FastAPI AI Service:** https://edusphere-learning-ai-x409.onrender.com/health  
**Hosted CI Run:** https://github.com/priyanshudangi011/edusphere/actions/runs/50166896121  
**Stack:** Next.js 15 (App Router, React 19, Tailwind CSS, TanStack Query) • Express.js (TypeScript) • Neon PostgreSQL + Prisma ORM • Upstash Redis + BullMQ • Python 3.11 + FastAPI + Pydantic + pytest

## Quick Start (Docker Compose — Complete Stack)
```powershell
docker compose up --build -d
```
Services started on isolated internal networks with non-root users and health checks:
- Web Frontend: `http://localhost:3000`
- Express API + Swagger Docs: `http://localhost:4000/api/v1/health` & `http://localhost:4000/api/v1/docs`
- Private Services (`edusphere_internal` only): PostgreSQL 16, Redis 7, FastAPI `learning-ai`, BullMQ `worker`

## Local Windows Development (Native Hot Reload)
1. Copy `.env.example` to `.env`.
2. Start PostgreSQL & Redis (`docker compose -f docker-compose.dev.yml up -d` or local PostgreSQL 18 on port `5433`).
3. Apply migrations & seed 21 courses across 2 tenants:
   ```powershell
   npm install
   npm run db:generate
   npx prisma migrate deploy --schema=packages/database/prisma/schema.prisma
   npm run db:seed
   ```
4. Start services:
   - Python FastAPI (`:8000`): `cd services/learning-ai; python -m uvicorn edusphere_ai.main:app --port 8000`
   - Express API (`:4000`): `npm run dev:api`
   - BullMQ / Outbox Worker: `npm run dev:worker`
   - Next.js Web (`:3000`): `npm run dev:web`

## Synthetic Demo Accounts (Local / Test Only — Password: `EduSphere!2026`)
| Role | Email | Capabilities |
| --- | --- | --- |
| Learner | `learner@edusphere.dev` | Catalog, enrollment, sequential lessons, timed quizzes, submissions, certificates, AI drawer |
| Instructor | `instructor@edusphere.dev` | Cohort analytics, explainable at-risk rules, interventions, announcements |
| Course Author | `author@edusphere.dev` | Course studio, topics/lessons, reordering, lifecycle transitions, version history |
| Assessor | `assessor@edusphere.dev` | Evaluation queue, rubric scoring, grade publication, audited revisions |
| Administrator | `admin@edusphere.dev` | User/role governance, queues, AI kill switch, prompt rollback, incident drills |

## Documentation & Evidence
- [Architecture](docs/ARCHITECTURE.md)
- [Database ERD](docs/DATABASE_ERD.md)
- [Security](docs/SECURITY.md)
- [AI & Agentic Architecture](docs/AI_ARCHITECTURE.md)
- [Submission Traceability Report](docs/SUBMISSION_TRACEABILITY_REPORT.md)
- [Test Results](docs/TEST_RESULTS.md)
- [Incident Reports](docs/INCIDENT_REPORTS.md)
- [Backup & Restore](docs/BACKUP_RESTORE.md)
- [Deployment Guide](docs/DEPLOYMENT.md) & [Render Blueprint](render.yaml)
- [Docker Runtime Evidence](docs/evidence/docker_runtime.txt)
- [Submission PDF](docs/EduSphere_Submission_Priyanshu_Dangi.pdf)
