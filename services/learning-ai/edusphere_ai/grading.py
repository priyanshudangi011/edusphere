from __future__ import annotations

import csv
import hashlib
import io
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

TWO_DP = Decimal("0.01")


def round_decimal(value: Decimal) -> Decimal:
    """Round using authoritative ROUND_HALF_UP to 2 decimal places."""
    return value.quantize(TWO_DP, rounding=ROUND_HALF_UP)


def compute_letter_grade(percentage: Decimal) -> str:
    if percentage >= Decimal("90.00"):
        return "A"
    if percentage >= Decimal("80.00"):
        return "B"
    if percentage >= Decimal("70.00"):
        return "C"
    if percentage >= Decimal("60.00"):
        return "D"
    return "F"


@dataclass(frozen=True)
class McqQuestionSpec:
    question_id: str
    points: Decimal
    correct_option_ids: frozenset[str]


@dataclass(frozen=True)
class McqAnswerSubmission:
    question_id: str
    selected_option_ids: frozenset[str]


def grade_mcq_attempt(
    questions: Iterable[McqQuestionSpec],
    submissions: Iterable[McqAnswerSubmission],
    passing_threshold_pct: Decimal = Decimal("70.00"),
) -> dict:
    """Deterministically grade an MCQ attempt using exact Decimal arithmetic."""
    sub_map = {s.question_id: s.selected_option_ids for s in submissions}
    total_score = Decimal("0.00")
    max_score = Decimal("0.00")
    breakdown = []

    for q in questions:
        if q.points < Decimal("0"):
            raise ValueError(f"Question {q.question_id} has negative points")
        max_score += q.points
        selected = sub_map.get(q.question_id, frozenset())
        is_correct = len(q.correct_option_ids) > 0 and selected == q.correct_option_ids
        awarded = q.points if is_correct else Decimal("0.00")
        total_score += awarded
        breakdown.append(
            {
                "question_id": q.question_id,
                "is_correct": is_correct,
                "points_awarded": str(round_decimal(awarded)),
                "max_points": str(round_decimal(q.points)),
            }
        )

    if max_score == Decimal("0.00"):
        percentage = Decimal("0.00")
    else:
        percentage = round_decimal((total_score / max_score) * Decimal("100.00"))

    return {
        "total_score": str(round_decimal(total_score)),
        "max_score": str(round_decimal(max_score)),
        "percentage": str(percentage),
        "letter_grade": compute_letter_grade(percentage),
        "passed": percentage >= passing_threshold_pct,
        "breakdown": breakdown,
    }


def aggregate_rubric_scores(
    criteria_max_points: dict[str, Decimal],
    awarded_points: dict[str, Decimal],
) -> dict:
    """Aggregate rubric criterion scores with strict bounds checking."""
    total = Decimal("0.00")
    max_total = Decimal("0.00")

    for cid, max_pts in criteria_max_points.items():
        if max_pts <= Decimal("0"):
            raise ValueError(f"Criterion {cid} max_points must be positive")
        max_total += max_pts
        pts = awarded_points.get(cid, Decimal("0.00"))
        if pts < Decimal("0") or pts > max_pts:
            raise ValueError(f"Awarded points {pts} for {cid} outside [0, {max_pts}]")
        total += pts

    pct = round_decimal((total / max_total) * Decimal("100.00")) if max_total > 0 else Decimal("0.00")
    return {
        "numeric_score": str(round_decimal(total)),
        "max_score": str(round_decimal(max_total)),
        "percentage": str(pct),
        "letter_grade": compute_letter_grade(pct),
    }


def import_courses_csv(csv_content: str) -> dict:
    """Validate and deduplicate course rows from CSV input safely."""
    if not csv_content or not csv_content.strip():
        raise ValueError("CSV input is empty")

    reader = csv.DictReader(io.StringIO(csv_content))
    required_cols = {"slug", "title", "category", "difficulty", "estimated_minutes"}
    if not reader.fieldnames or not required_cols.issubset(set(reader.fieldnames)):
        missing = sorted(required_cols - set(reader.fieldnames or []))
        raise ValueError(f"Missing required CSV columns: {', '.join(missing)}")

    valid_rows = []
    errors = []
    seen_slugs: set[str] = set()

    for idx, row in enumerate(reader, start=2):
        slug = (row.get("slug") or "").strip().lower()
        title = (row.get("title") or "").strip()
        category = (row.get("category") or "").strip()
        difficulty = (row.get("difficulty") or "").strip().upper()
        raw_minutes = (row.get("estimated_minutes") or "").strip()

        if not slug or not title or not category:
            errors.append({"row": idx, "error": "Missing required slug, title, or category"})
            continue
        if slug in seen_slugs:
            errors.append({"row": idx, "error": f"Duplicate slug detected: {slug}"})
            continue
        if difficulty not in {"BEGINNER", "INTERMEDIATE", "ADVANCED"}:
            errors.append({"row": idx, "error": f"Invalid difficulty '{difficulty}'"})
            continue
        try:
            minutes = int(raw_minutes)
            if minutes <= 0:
                raise ValueError()
        except ValueError:
            errors.append({"row": idx, "error": f"Invalid estimated_minutes '{raw_minutes}'"})
            continue

        seen_slugs.add(slug)
        valid_rows.append(
            {
                "slug": slug,
                "title": title,
                "category": category,
                "difficulty": difficulty,
                "estimated_minutes": minutes,
            }
        )

    return {"imported": valid_rows, "errors": errors, "duplicate_count": sum(1 for e in errors if "Duplicate" in e["error"])}


def prepare_certificate_payload(
    learner_id: str,
    learner_name: str,
    course_id: str,
    course_title: str,
    final_score_pct: Decimal,
    certificate_code: str,
) -> dict:
    """Prepare deterministic certificate payload and verification SHA-256 digest."""
    normalized_pct = round_decimal(final_score_pct)
    if normalized_pct < Decimal("70.00"):
        raise ValueError("Certificate requires at least 70.00% final score")
    digest = hashlib.sha256(f"{learner_id}:{course_id}:{certificate_code}".encode("utf-8")).hexdigest()
    return {
        "certificate_code": certificate_code,
        "learner_name": learner_name.strip(),
        "course_title": course_title.strip(),
        "final_score_percent": str(normalized_pct),
        "verification_hash": digest,
    }
