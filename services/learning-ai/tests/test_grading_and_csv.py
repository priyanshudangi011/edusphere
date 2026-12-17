from decimal import Decimal
import pytest
from edusphere_ai.grading import (
    McqAnswerSubmission,
    McqQuestionSpec,
    aggregate_rubric_scores,
    grade_mcq_attempt,
    import_courses_csv,
    prepare_certificate_payload,
)


def test_deterministic_mcq_grading_decimal_rounding():
    questions = [
        McqQuestionSpec("q1", Decimal("10.00"), frozenset({"a"})),
        McqQuestionSpec("q2", Decimal("10.00"), frozenset({"b", "c"})),
        McqQuestionSpec("q3", Decimal("10.00"), frozenset({"d"})),
    ]
    subs = [
        McqAnswerSubmission("q1", frozenset({"a"})),
        McqAnswerSubmission("q2", frozenset({"b", "c"})),
        McqAnswerSubmission("q3", frozenset({"wrong"})),
    ]
    res = grade_mcq_attempt(questions, subs, Decimal("66.00"))
    assert res["total_score"] == "20.00"
    assert res["max_score"] == "30.00"
    assert res["percentage"] == "66.67"
    assert res["letter_grade"] == "D"
    assert res["passed"] is True


def test_rubric_aggregation_bounds_check():
    res = aggregate_rubric_scores(
        {"c1": Decimal("40"), "c2": Decimal("35"), "c3": Decimal("25")},
        {"c1": Decimal("36"), "c2": Decimal("32"), "c3": Decimal("22")},
    )
    assert res["numeric_score"] == "90.00"
    assert res["percentage"] == "90.00"
    assert res["letter_grade"] == "A"

    with pytest.raises(ValueError):
        aggregate_rubric_scores({"c1": Decimal("40")}, {"c1": Decimal("45")})


def test_csv_importer_handles_duplicates_and_malformed_rows():
    csv_text = (
        "slug,title,category,difficulty,estimated_minutes\n"
        "intro-py,Intro to Python,Python,BEGINNER,120\n"
        "intro-py,Duplicate Python,Python,BEGINNER,120\n"
        "bad-diff,Bad Course,AI,EXPERT,60\n"
        "bad-min,Bad Mins,AI,BEGINNER,-5\n"
    )
    res = import_courses_csv(csv_text)
    assert len(res["imported"]) == 1
    assert res["duplicate_count"] == 1
    assert len(res["errors"]) == 3

    with pytest.raises(ValueError):
        import_courses_csv("slug,title\nx,y\n")


def test_certificate_payload_threshold():
    cert = prepare_certificate_payload("u1", "Aarav Mehta", "c1", "Web Architecture", Decimal("88.5"), "EDU-001")
    assert cert["final_score_percent"] == "88.50"
    assert len(cert["verification_hash"]) == 64

    with pytest.raises(ValueError):
        prepare_certificate_payload("u1", "Aarav", "c1", "Web", Decimal("65.0"), "EDU-002")
