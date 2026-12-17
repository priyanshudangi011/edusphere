from __future__ import annotations

import argparse
import json
import time
from decimal import Decimal

from .grading import McqAnswerSubmission, McqQuestionSpec, grade_mcq_attempt, import_courses_csv


def main() -> None:
    parser = argparse.ArgumentParser(prog="edusphere-cli", description="EduSphere Python Grading & Content CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    bench = sub.add_parser("benchmark", help="Run deterministic MCQ grading performance benchmark")
    bench.add_argument("--iterations", type=int, default=1000)

    csv_cmd = sub.add_parser("validate-csv", help="Validate a course CSV file")
    csv_cmd.add_argument("--file", required=True)

    args = parser.parse_args()

    if args.command == "benchmark":
        questions = [
            McqQuestionSpec(f"q-{i}", Decimal("10.00"), frozenset({f"opt-{i}-a"}))
            for i in range(20)
        ]
        submissions = [
            McqAnswerSubmission(f"q-{i}", frozenset({f"opt-{i}-a"}))
            for i in range(20)
        ]
        start = time.perf_counter()
        last = None
        for _ in range(args.iterations):
            last = grade_mcq_attempt(questions, submissions)
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        print(
            json.dumps(
                {
                    "iterations": args.iterations,
                    "elapsed_ms": round(elapsed_ms, 2),
                    "throughput_attempts_per_sec": round(args.iterations / max(elapsed_ms / 1000.0, 0.0001), 1),
                    "sample_result": {"percentage": last["percentage"], "letter_grade": last["letter_grade"]},
                },
                indent=2,
            )
        )
    elif args.command == "validate-csv":
        with open(args.file, "r", encoding="utf-8") as f:
            result = import_courses_csv(f.read())
        print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
