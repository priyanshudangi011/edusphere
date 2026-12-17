from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
import time
from decimal import Decimal
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field

from .agent_state import MCP_TOOL_MANIFEST, AgentStateMachine
from .analytics import CohortRow, evaluate_cohort_analytics
from .grading import McqAnswerSubmission, McqQuestionSpec, grade_mcq_attempt
from .rag_eval import generate_assistant_reply, run_golden_eval

app = FastAPI(title="EduSphere Learning Analytics & AI Service", version="1.0.0")
AI_CONCURRENCY = asyncio.Semaphore(16)


async def verify_service_auth(
    request: Request,
    x_service_timestamp: str | None = Header(default=None),
    x_service_signature: str | None = Header(default=None),
) -> None:
    secret = os.getenv("SERVICE_TO_SERVICE_SECRET", "").strip()
    if not secret:
        return
    if not x_service_timestamp or not x_service_signature:
        raise HTTPException(status_code=401, detail="Missing service authentication headers")
    try:
        ts = int(x_service_timestamp)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid timestamp") from exc
    if abs(time.time() - ts) > 300:
        raise HTTPException(status_code=401, detail="Expired service signature")

    body_bytes = await request.body()
    payload = f"{x_service_timestamp}:{request.method.upper()}:{request.url.path}:{body_bytes.decode('utf-8')}"
    expected = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, x_service_signature):
        raise HTTPException(status_code=401, detail="Invalid service HMAC signature")


class CohortAnalyticsRequest(BaseModel):
    rows: list[dict[str, Any]] = Field(default_factory=list)


class McqGradeRequest(BaseModel):
    questions: list[dict[str, Any]]
    submissions: list[dict[str, Any]]
    passing_threshold_pct: float = 70.0


class AiAssistRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    mode: str = "assistant"
    promptVersion: str = "v2.0.0"
    systemPrompt: str = ""
    chunks: list[dict[str, Any]] = Field(default_factory=list)
    learnerContext: dict[str, Any] = Field(default_factory=dict)


@app.get("/health")
async def health() -> dict[str, Any]:
    return {"status": "healthy", "service": "edusphere-learning-ai", "version": "1.0.0"}


@app.get("/ready")
async def ready() -> dict[str, Any]:
    return {"ready": True, "provider": os.getenv("AI_PROVIDER", "mock")}


@app.get("/internal/mcp/tools", dependencies=[Depends(verify_service_auth)])
async def list_mcp_tools() -> dict[str, Any]:
    return {"tools": MCP_TOOL_MANIFEST}


@app.post("/internal/analytics/cohort", dependencies=[Depends(verify_service_auth)])
async def cohort_analytics(req: CohortAnalyticsRequest) -> dict[str, Any]:
    rows = [
        CohortRow(
            learner_id=str(r.get("learnerId", "")),
            course_id=str(r.get("courseId", "")),
            progress_percent=float(r.get("progressPercent", 0)),
            days_since_enroll=int(r.get("daysSinceEnroll", 0)),
            avg_quiz_score=float(r["avgQuizScore"]) if r.get("avgQuizScore") is not None else None,
        )
        for r in req.rows
    ]
    return {"summary": evaluate_cohort_analytics(rows)}


@app.post("/internal/grade/mcq", dependencies=[Depends(verify_service_auth)])
async def grade_mcq(req: McqGradeRequest) -> dict[str, Any]:
    q_specs = [
        McqQuestionSpec(
            question_id=str(q["questionId"]),
            points=Decimal(str(q.get("points", 10))),
            correct_option_ids=frozenset(str(o) for o in q.get("correctOptionIds", [])),
        )
        for q in req.questions
    ]
    subs = [
        McqAnswerSubmission(
            question_id=str(s["questionId"]),
            selected_option_ids=frozenset(str(o) for o in s.get("selectedOptionIds", [])),
        )
        for s in req.submissions
    ]
    return grade_mcq_attempt(q_specs, subs, Decimal(str(req.passing_threshold_pct)))


@app.post("/internal/ai/assist", dependencies=[Depends(verify_service_auth)])
async def ai_assist(req: AiAssistRequest) -> dict[str, Any]:
    async with AI_CONCURRENCY:
        return await generate_assistant_reply(
            message=req.message,
            mode=req.mode,
            prompt_version=req.promptVersion,
            system_prompt=req.systemPrompt,
            chunks=req.chunks,
            learner_context=req.learnerContext,
        )


@app.post("/internal/ai/eval", dependencies=[Depends(verify_service_auth)])
async def ai_eval() -> dict[str, Any]:
    return await run_golden_eval()


@app.post("/internal/agent/simulate", dependencies=[Depends(verify_service_auth)])
async def simulate_agent(body: dict[str, Any]) -> dict[str, Any]:
    sm = AgentStateMachine(user_id=str(body.get("userId", "u1")), goal=str(body.get("goal", "Study plan")))
    return sm.run_until_approval(target_tool=str(body.get("tool", "propose_learning_reminder")))
