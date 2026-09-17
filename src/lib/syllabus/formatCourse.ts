import type { AnalyzedSyllabusCourse } from "@/app/api/syllabus/analyze/route";
import type { Course } from "@/components/features/syllabus/course";

export function formatKoreanDateWithWeekday(iso: string | null): string {
  if (!iso) return "날짜 확인 필요";
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "날짜 확인 필요";
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][date.getDay()];
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${weekday})`;
}

export function toDisplayCourse(analyzed: AnalyzedSyllabusCourse): Course {
  const { data } = analyzed;
  const weightsSum =
    data.gradeWeights.midterm +
    data.gradeWeights.final +
    data.gradeWeights.assignment +
    data.gradeWeights.other;

  return {
    id: analyzed.id,
    name: data.courseName,
    assignmentsSummary: `총 ${data.assignments.length}개`,
    weights: data.gradeWeights,
    weightsNeedsReview:
      analyzed.status === "error" || !data.weightsConfident || weightsSum === 0,
    meetings: data.meetings,
    meetingsNeedsReview: analyzed.status === "error" || !data.meetingsConfident,
    midtermDateIso: data.midtermDate,
    finalDateIso: data.finalDate,
    // 강의계획서에는 보통 마감 "시각"까지는 안 적혀 있어서 일단 null로 두고,
    // 필요하면 검수 화면에서 AssignmentsField로 직접 채워 넣는다.
    rawAssignments: data.assignments.map((assignment) => ({ ...assignment, dueTime: null })),
    analysisFailed: analyzed.status === "error",
    analysisErrorMessage: analyzed.errorMessage ?? null,
  };
}
