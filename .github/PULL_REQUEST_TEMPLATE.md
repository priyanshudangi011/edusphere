## Summary
Describe the change, its assessment alignment, and affected packages (`apps/web`, `apps/api`, `packages/database`, `packages/shared`, `services/learning-ai`).

## Governance & Safety Checklist
- [ ] TypeScript typecheck passes (`npm run typecheck`)
- [ ] ESLint passes (`npm run lint`)
- [ ] Database migrations reviewed against `docs/MIGRATION_CHECKLIST.md`
- [ ] Authorization / tenant isolation tests updated if endpoints or data scopes changed
- [ ] AI prompt / agent changes recorded in `services/learning-ai/prompts/registry.json` and evaluated against golden dataset
- [ ] No real credentials, secrets, or PII added
