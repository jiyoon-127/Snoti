// KAIST 성적 체계(4.3 만점) 기준 평점 환산표. P(Pass)/NP(No Pass)는 학점엔 들어가지만
// 평점 평균 계산에선 빠진다(KAIST 실제 규정과 동일).
const GRADE_POINTS: Record<string, number> = {
  "A+": 4.3,
  A0: 4.0,
  "A-": 3.7,
  "B+": 3.3,
  B0: 3.0,
  "B-": 2.7,
  "C+": 2.3,
  C0: 2.0,
  "C-": 1.7,
  "D+": 1.3,
  D0: 1.0,
  "D-": 0.7,
  F: 0.0,
};

export const GRADE_OPTIONS = [...Object.keys(GRADE_POINTS), "P", "NP"] as const;

export function gradePoint(grade: string): number | null {
  return grade in GRADE_POINTS ? GRADE_POINTS[grade] : null;
}

export type GpaInput = { creditHours: number | null; grade: string | null };

// 평점 평균 = 학점으로 가중한 평균. 학점이나 평점이 없는 과목, P/NP는 분모·분자 모두에서 빠진다.
export function computeGpa(courses: GpaInput[]): { gpa: number | null; totalCredits: number } {
  let weightedSum = 0;
  let gpaCredits = 0;
  let totalCredits = 0;

  for (const course of courses) {
    if (course.creditHours) totalCredits += course.creditHours;

    if (!course.creditHours || !course.grade) continue;
    const point = gradePoint(course.grade);
    if (point === null) continue; // P/NP 등 평점 계산 제외 대상

    weightedSum += point * course.creditHours;
    gpaCredits += course.creditHours;
  }

  return {
    gpa: gpaCredits > 0 ? Math.round((weightedSum / gpaCredits) * 100) / 100 : null,
    totalCredits,
  };
}
