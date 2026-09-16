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
    rawAssignments: data.assignments,
    analysisFailed: analyzed.status === "error",
    analysisErrorMessage: analyzed.errorMessage ?? null,
  };
}
