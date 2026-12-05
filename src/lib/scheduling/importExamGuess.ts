// 가져온 일정을 "과제 / 중간고사 / 기말고사" 중 무엇으로 등록할지 — 드롭다운의 기본값만 정한다(사용자가 바꿀 수 있다).
// 제목에 시험 단어가 없으면 과제. 시험 단어가 있으면 중간·기말 단어로 고르고, 둘 다 없으면("시험", "Exam")
// 학기 기간의 앞 절반이면 중간, 뒤 절반이면 기말. "Final Project"·"중간 발표"처럼 시험 단어가 없는 건 과제로 둔다.
export type ImportRegisterKind = "assignment" | "midterm" | "final";

const EXAM_WORD = /시험|고사|exam|midterm|mid-term/i;

export function guessImportRegisterKind(
  title: string,
  dateIso: string,
  semester: { startDate: string; endDate: string } | null
): ImportRegisterKind {
  if (!EXAM_WORD.test(title)) return "assignment";
  if (/중간|midterm|mid-term/i.test(title)) return "midterm";
  if (/기말|final/i.test(title)) return "final";
  if (!semester) return "midterm";
  const middle = (Date.parse(semester.startDate) + Date.parse(semester.endDate)) / 2;
  return Date.parse(dateIso) < middle ? "midterm" : "final";
}

export const IMPORT_REGISTER_LABELS: Record<ImportRegisterKind, string> = {
  assignment: "과제로 등록",
  midterm: "중간고사로 등록",
  final: "기말고사로 등록",
};
