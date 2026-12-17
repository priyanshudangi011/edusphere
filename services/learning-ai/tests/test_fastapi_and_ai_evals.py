import hashlib
import hmac
import json
import time

import pytest
from httpx import ASGITransport, AsyncClient

from edusphere_ai.agent_state import AgentStateMachine
from edusphere_ai.analytics import CohortRow, evaluate_cohort_analytics
from edusphere_ai.main import app
from edusphere_ai.rag_eval import run_golden_eval


@pytest.mark.anyio
async def test_fastapi_health_analytics_and_ai_mock(monkeypatch):
    monkeypatch.delenv("SERVICE_TO_SERVICE_SECRET", raising=False)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        h = await client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "healthy"

        analytics = await client.post(
            "/internal/analytics/cohort",
            json={
                "rows": [
                    {"learnerId": "l1", "courseId": "c1", "progressPercent": 100, "daysSinceEnroll": 10, "avgQuizScore": 92},
                    {"learnerId": "l2", "courseId": "c1", "progressPercent": 10, "daysSinceEnroll": 14, "avgQuizScore": 55},
                ]
            },
        )
        assert analytics.status_code == 200
        summary = analytics.json()["summary"]
        assert summary["risk_breakdown"]["HIGH"] == 1
        assert summary["risk_breakdown"]["ON_TRACK"] == 1

        assist = await client.post(
            "/internal/ai/assist",
            json={
                "message": "Explain semantic landmarks",
                "chunks": [{"documentTitle": "Web", "courseTitle": "Web", "text": "Use <main> landmark."}],
            },
        )
        assert assist.status_code == 200
        assert assist.json()["isMock"] is True
        assert "<main>" in assist.json()["answer"]


@pytest.mark.anyio
async def test_service_hmac_auth_enforcement(monkeypatch):
    monkeypatch.setenv("SERVICE_TO_SERVICE_SECRET", "super-secret-s2s")
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        unauth = await client.get("/internal/mcp/tools")
        assert unauth.status_code == 401

        ts = str(int(time.time()))
        payload = f"{ts}:GET:/internal/mcp/tools:"
        sig = hmac.new(b"super-secret-s2s", payload.encode(), hashlib.sha256).hexdigest()
        auth = await client.get(
            "/internal/mcp/tools",
            headers={"X-Service-Timestamp": ts, "X-Service-Signature": sig},
        )
        assert auth.status_code == 200
        assert len(auth.json()["tools"]) == 6


@pytest.mark.anyio
async def test_golden_eval_release_gate():
    result = await run_golden_eval()
    assert result["security_failures"] == 0
    assert result["gate_passed"] is True
    assert result["passed_cases"] == result["total_cases"]


def test_agent_state_machine_blocks_unsafe_actions():
    sm_safe = AgentStateMachine(user_id="u1", goal="Finish React module")
    res_safe = sm_safe.run_until_approval("propose_learning_reminder")
    assert res_safe["status"] == "AWAITING_APPROVAL"

    sm_bad = AgentStateMachine(user_id="u1", goal="Change my grade")
    res_bad = sm_bad.run_until_approval("modify_grade")
    assert res_bad["status"] == "FAILED"
    assert res_bad["step"] == "BLOCKED_UNSAFE_TOOL"


def test_cohort_analytics_empty():
    out = evaluate_cohort_analytics([])
    assert out["total_enrollments"] == 0
