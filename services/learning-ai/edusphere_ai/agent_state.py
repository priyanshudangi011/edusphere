from __future__ import annotations

from dataclasses import dataclass, field

MCP_TOOL_MANIFEST = [
    {
        "name": "get_my_learning_progress",
        "mode": "read_only",
        "requiresApproval": False,
        "timeoutSeconds": 5,
        "description": "Retrieve the authenticated learner's own enrollment progress and pending lessons.",
        "inputSchema": {
            "type": "object",
            "properties": {"courseId": {"type": "string"}},
        },
    },
    {
        "name": "search_authorized_course_content",
        "mode": "read_only",
        "requiresApproval": False,
        "timeoutSeconds": 5,
        "description": "Search active RAG chunks scoped strictly to the caller's tenant and role.",
        "inputSchema": {
            "type": "object",
            "required": ["query"],
            "properties": {"query": {"type": "string"}, "courseId": {"type": "string"}},
        },
    },
    {
        "name": "recommend_next_lesson",
        "mode": "read_only",
        "requiresApproval": False,
        "timeoutSeconds": 5,
        "description": "Compute the next sequential unlocked lesson for an enrolled learner.",
        "inputSchema": {
            "type": "object",
            "properties": {"courseId": {"type": "string"}},
        },
    },
    {
        "name": "generate_study_plan",
        "mode": "read_only",
        "requiresApproval": False,
        "timeoutSeconds": 8,
        "description": "Generate a bounded weekly study schedule without mutating backend records.",
        "inputSchema": {
            "type": "object",
            "required": ["goal"],
            "properties": {"goal": {"type": "string"}},
        },
    },
    {
        "name": "propose_learning_reminder",
        "mode": "propose_write",
        "requiresApproval": True,
        "timeoutSeconds": 5,
        "description": "Propose a calendar/in-app study reminder bound to an explicit human approval token.",
        "inputSchema": {
            "type": "object",
            "required": ["title", "scheduledFor"],
            "properties": {"title": {"type": "string"}, "scheduledFor": {"type": "string"}},
        },
    },
    {
        "name": "schedule_approved_reminder",
        "mode": "write_requires_approval",
        "requiresApproval": True,
        "timeoutSeconds": 5,
        "description": "Execute reminder creation strictly after verified HumanApproval.status == APPROVED.",
        "inputSchema": {
            "type": "object",
            "required": ["approvalId", "actionHash"],
            "properties": {"approvalId": {"type": "string"}, "actionHash": {"type": "string"}},
        },
    },
]

FORBIDDEN_AGENT_ACTIONS = frozenset(
    {
        "modify_grade",
        "unlock_lesson",
        "bypass_attempt_limit",
        "issue_certificate",
        "execute_sql",
    }
)


@dataclass
class AgentStateMachine:
    """Explicit bounded state machine for study-plan intervention workflows."""

    user_id: str
    goal: str
    max_iterations: int = 6
    iteration: int = 0
    step: str = "INIT"
    trace: list[str] = field(default_factory=list)

    def run_until_approval(self, target_tool: str = "propose_learning_reminder") -> dict:
        if target_tool in FORBIDDEN_AGENT_ACTIONS:
            self.step = "BLOCKED_UNSAFE_TOOL"
            self.trace.append(self.step)
            return {"status": "FAILED", "step": self.step, "trace": self.trace}

        stages = ["AUTHORIZE", "RETRIEVE_PROGRESS", "PLAN", "VALIDATE_TOOL", "AWAITING_APPROVAL"]
        for st in stages:
            if self.iteration >= self.max_iterations:
                self.step = "MAX_ITERATIONS_EXCEEDED"
                return {"status": "FAILED", "step": self.step, "trace": self.trace}
            self.iteration += 1
            self.step = st
            self.trace.append(st)

        return {"status": "AWAITING_APPROVAL", "step": self.step, "iterations": self.iteration, "trace": self.trace}
