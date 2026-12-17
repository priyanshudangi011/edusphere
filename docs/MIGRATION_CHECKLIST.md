# Database Migration & Content Governance Checklist

1. **Additive First**: Prefer additive columns (`NULL`able or with safe defaults) before destructive drops.
2. **Lock Safety**: Avoid full-table rewrites on large tables without staged backfills.
3. **Check Constraints & Indexes**: Verify uniqueness (`@@unique`) and `CHECK` constraints cover concurrency invariants (`progressPercent`, `priceCents`, `attemptNumber`, `certificateCode`).
4. **Rollback Plan**: Verify `prisma migrate diff` / manual SQL rollback script before applying to staging/production.
5. **Seed Idempotency**: Confirm `npm run db:seed` uses `upsert` / existence checks and never duplicates tenants, courses, or prompt versions.
6. **Prompt & Eval Governance**: Any prompt edit requires a new `PromptVersion` row, an evaluation run against `services/learning-ai/evals/golden_dataset.json`, and rollback instructions (`POST /api/v1/admin/prompts/:key/activate`).
