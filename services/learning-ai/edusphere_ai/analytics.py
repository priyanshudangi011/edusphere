from __future__ import annotations

from dataclasses import dataclass
from statistics import mean


@dataclass
class CohortRow:
    learner_id: str
    course_id: str
    progress_percent: float
    days_since_enroll: int
    avg_quiz_score: float | None = None


def evaluate_cohort_analytics(rows: list[CohortRow]) -> dict:
    """Compute explainable cohort completion and at-risk learner summaries.

    Rules (transparent, advisory-only — never penalizes learners automatically):
    - HIGH risk: >= 7 days enrolled with < 25% progress AND quiz average < 70%
    - MEDIUM risk: either >= 7 days enrolled with < 25% progress OR quiz average < 70%
    - ON_TRACK: all other learners
    """
    if not rows:
        return {
            "total_enrollments": 0,
            "average_progress_percent": 0.0,
            "completion_rate_percent": 0.0,
            "risk_breakdown": {"HIGH": 0, "MEDIUM": 0, "ON_TRACK": 0},
            "recommendations": [],
        }

    risk_counts = {"HIGH": 0, "MEDIUM": 0, "ON_TRACK": 0}
    completed = 0
    for r in rows:
        if r.progress_percent >= 100:
            completed += 1
        low_pace = r.days_since_enroll >= 7 and r.progress_percent < 25
        low_quiz = r.avg_quiz_score is not None and r.avg_quiz_score < 70
        if low_pace and low_quiz:
            risk_counts["HIGH"] += 1
        elif low_pace or low_quiz:
            risk_counts["MEDIUM"] += 1
        else:
            risk_counts["ON_TRACK"] += 1

    avg_progress = round(mean(r.progress_percent for r in rows), 2)
    completion_rate = round((completed / len(rows)) * 100.0, 2)

    recs = []
    if risk_counts["HIGH"] + risk_counts["MEDIUM"] > 0:
        recs.append("Send supportive office-hours check-in to MEDIUM/HIGH risk learners.")
    if avg_progress < 50:
        recs.append("Consider posting a mid-module pacing guide announcement.")

    return {
        "total_enrollments": len(rows),
        "average_progress_percent": avg_progress,
        "completion_rate_percent": completion_rate,
        "risk_breakdown": risk_counts,
        "recommendations": recs,
        "formula_notes": "Advisory rules based on enrollment duration >= 7d, progress < 25%, and quiz avg < 70%.",
    }
