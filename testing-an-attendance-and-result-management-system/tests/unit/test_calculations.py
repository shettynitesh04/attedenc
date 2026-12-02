import pytest
import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../python_backend")))
from app.services.calculations import (
    calculate_attendance_percentage,
    is_attendance_shortage,
    calculate_grade_and_point,
    calculate_result_metrics,
    calculate_sgpa,
)


@pytest.mark.parametrize(
    "present,conducted,expected",
    [
        (15, 20, 75.0),
        (0, 0, 0.0),
        (18, 20, 90.0),
        (22, 20, 100.0),
    ],
)
def test_attendance_percentage_boundaries(present, conducted, expected):
    assert calculate_attendance_percentage(present, conducted) == expected


@pytest.mark.parametrize(
    "pct,threshold,shortage",
    [
        (74.99, 75.0, True),
        (75.0, 75.0, False),
        (60.0, 75.0, True),
    ],
)
def test_attendance_shortage_thresholds(pct, threshold, shortage):
    assert is_attendance_shortage(pct, threshold) is shortage


@pytest.mark.parametrize(
    "pct,grade,gp,status",
    [
        (95.0, "O", 10.0, "Pass"),
        (90.0, "O", 10.0, "Pass"),
        (89.9, "A+", 9.0, "Pass"),
        (80.0, "A+", 9.0, "Pass"),
        (70.0, "A", 8.0, "Pass"),
        (60.0, "B+", 7.0, "Pass"),
        (50.0, "B", 6.0, "Pass"),
        (40.0, "C", 5.0, "Pass"),
        (39.9, "F", 0.0, "Fail"),
    ],
)
def test_grade_equivalence_partitions(pct, grade, gp, status):
    assert calculate_grade_and_point(pct) == (grade, gp, status)


def test_marks_over_maximum_raises_error():
    with pytest.raises(ValueError, match="exceed maximum"):
        calculate_result_metrics(internal=31, external=40, assignment=8, practical=8)


def test_negative_marks_raises_error():
    with pytest.raises(ValueError, match="Negative marks"):
        calculate_result_metrics(internal=-1, external=40, assignment=8, practical=8)


def test_sgpa_weighted_credits():
    sgpa = calculate_sgpa([{"credits": 4, "grade_point": 9.0}, {"credits": 4, "grade_point": 8.0}])
    assert sgpa == 8.5
