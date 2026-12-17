# EduSphere AI, RAG & Stateful Agentic Architecture

## 1. Authorized Retrieval Pipeline (PostgreSQL Persistent Store)
- **Why PostgreSQL `FLOAT[]` + Hybrid Keyword Scoring**: Standard Windows PostgreSQL 18 and `postgres:16-alpine` containers do not bundle `pgvector` binaries by default. EduSphere persists deterministic 64-dimensional normalized vectors in PostgreSQL (`AiChunk.embeddingVector DOUBLE PRECISION[]`) alongside chunk text and metadata. Cosine similarity + keyword boost runs after strict SQL filtering (`organizationId = req.auth.organizationId`, `status = 'ACTIVE'`, `allowedRoles`, and enrolled/published course scope).
- **Untrusted Data Treatment**: Retrieved chunks are filtered for instruction-injection phrases (`ignore previous instructions`, `system prompt:`) and presented strictly as reference context.

## 2. Provider-Agnostic AI & Graceful Degradation
- `services/learning-ai/edusphere_ai/rag_eval.py` supports any OpenAI-compatible endpoint (`OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`) and automatically uses a deterministic mock provider (`isMock: true`) when credentials are absent.
- **Kill Switch & Prompt Rollback**: Administrators can disable AI (`ai_assistant_enabled = false`) or roll back `PromptVersion` (`v2.0.0` → `v1.0.0`) from the Admin Governance Console while keeping all core LMS workflows 100% operational.

## 3. Stateful Human-Approved Agentic Workflow
- Workflow stages: `AUTHORIZE -> RETRIEVE_PROGRESS -> PLAN -> VALIDATE_TOOL -> AWAITING_APPROVAL -> EXECUTE -> VERIFY -> COMPLETED`.
- Checkpoints persist in PostgreSQL (`AgentCheckpoint`), and write proposals create a `HumanApproval` row bound to `userId`, `expiresAt` (30m), `idempotencyKey`, and canonical `actionHash` (SHA-256).
- Read-only MCP tools (`get_my_learning_progress`, `search_authorized_course_content`, `recommend_next_lesson`, `generate_study_plan`) are separated from approval-gated write tools (`propose_learning_reminder`, `schedule_approved_reminder`).
- Forbidden actions (`modify_grade`, `unlock_lesson`, `bypass_attempt_limit`, `issue_certificate`, `execute_sql`) are hard-blocked.
