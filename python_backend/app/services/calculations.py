from typing import List, Dict, Tuple


def calculate_attendance_percentage(present_classes: int, conducted_classes: int) -> float:
    if conducted_classes <= 0 or present_classes < 0:
        return 0.0
    bounded = min(present_classes, conducted_classes)
    return round((bounded / conducted_classes) * 100.0, 2)


def is_attendance_shortage(percentage: float, min_threshold: float = 75.0) -> bool:
    return percentage < min_threshold


def calculate_grade_and_point(percentage: float, passing_pct: float = 40.0) -> Tuple[str, float, str]:
    if percentage < passing_pct:
        return ("F", 0.0, "Fail")
    if percentage >= 90:
        return ("O", 10.0, "Pass")
    if percentage >= 80:
        return ("A+", 9.0, "Pass")
    if percentage >= 70:
        return ("A", 8.0, "Pass")
    if percentage >= 60:
        return ("B+", 7.0, "Pass")
    if percentage >= 50:
        return ("B", 6.0, "Pass")
    return ("C", 5.0, "Pass")


def calculate_result_metrics(
    internal: float,
    external: float,
    assignment: float,
    practical: float,
    max_internal: float = 30,
    max_external: float = 50,
    max_assignment: float = 10,
    max_practical: float = 10,
    passing_pct: float = 40.0,
) -> Dict[str, object]:
    if min(internal, external, assignment, practical) < 0:
        raise ValueError("Negative marks are not permitted.")
    if internal > max_internal or external > max_external or assignment > max_assignment or practical > max_practical:
        raise ValueError("Marks exceed maximum allowed limits.")

    max_total = max_internal + max_external + max_assignment + max_practical
    total = round(internal + external + assignment + practical, 2)
    pct = round((total / max_total) * 100.0, 2) if max_total > 0 else 0.0
    grade, gp, status = calculate_grade_and_point(pct, passing_pct)
    return {
        "total_marks": total,
        "max_marks": max_total,
        "percentage": pct,
        "grade": grade,
        "grade_point": gp,
        "result_status": status,
    }


def calculate_sgpa(subject_results: List[Dict[str, float]]) -> float:
    total_credits = sum(item["credits"] for item in subject_results)
    if total_credits <= 0:
        return 0.0
    weighted = sum(item["credits"] * item["grade_point"] for item in subject_results)
    return round(weighted / total_credits, 2)
