import type { SyllabusCourse } from "@/lib/syllabus/schema";

// 강의계획서 AI 답을 형식에 맞게 검사·정리한다(AI 호출 없음). 예전엔 한 항목만 형식이 틀려도
// (요일 7, 비율 120, 날짜 "10/20") 과목 전체가 "추출 실패"가 됐다. 이제는 고칠 수 있는 건 여기서
// 고치고, 못 고친 항목만 issues로 돌려줘서 그 항목만 AI에게 한 번 더 묻는다(extract.ts).
// 다시 물어도 안 되면 그 항목만 비우고 "확인 필요"로 둔다 — 나머지 정보는 살린다.

export type SyllabusIssueField = "midtermDate" | "finalDate" | "assignments" | "gradeWeights" | "meetings";
export type SyllabusIssue = { field: SyllabusIssueField; detail: string };

const CURRENT_YEAR = new Date().getFullYear();

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// "2026-10-20", "2026.10.20", "2026/10/20", "2026년 10월 20일" → "2026-10-20". 연도가 없거나 실제로
// 없는 날짜, 올해와 너무 먼 연도(잘못 읽었을 가능성)는 null.
export function normalizeIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?$/);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (Math.abs(year - CURRENT_YEAR) > 1 || !isRealDate(year, month, day)) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// 검토 화면 경고용 — 강의계획서에서 읽은 날짜가 학기 기간 밖이면(예: 학기 8/31~12/18인데 2027년) true.
// 학기를 아직 모르거나 날짜가 없으면 false. 저장은 막지 않고 "학기 기간 밖" 표시만 한다.
export function isOutsideSemester(
  dateIso: string | null | undefined,
  semester: { startDate: string; endDate: string } | null | undefined
): boolean {
  if (!dateIso || !semester?.startDate || !semester.endDate) return false;
  return dateIso < semester.startDate || dateIso > semester.endDate;
}

// "09:00", "9:00", "9시", "9시 30분", "21:30" → "HH:mm". 못 읽으면 null.
export function normalizeTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{1,2})\s*(?::|시)\s*(?:(\d{1,2})\s*분?)?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asWeight(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace("%", "")) : NaN;
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function reviewSyllabusCourse(raw: unknown): { course: SyllabusCourse; issues: SyllabusIssue[] } {
  const input = asRecord(raw);
  const issues: SyllabusIssue[] = [];

  const reviewDate = (field: "midtermDate" | "finalDate", label: string): string | null => {
    const value = input[field];
    if (value === null || value === undefined || value === "") return null;
    const normalized = normalizeIsoDate(value);
    if (!normalized) issues.push({ field, detail: `${label} 날짜 "${String(value)}"를 YYYY-MM-DD로 읽을 수 없어요` });
    return normalized;
  };
  const midtermDate = reviewDate("midtermDate", "중간고사");
  const finalDate = reviewDate("finalDate", "기말고사");
  if (midtermDate && finalDate && midtermDate > finalDate) {
    issues.push({ field: "midtermDate", detail: `중간고사(${midtermDate})가 기말고사(${finalDate})보다 늦어요` });
    issues.push({ field: "finalDate", detail: `기말고사(${finalDate})가 중간고사(${midtermDate})보다 빨라요` });
  }

  const unreadableDues: string[] = [];
  const assignments = (Array.isArray(input.assignments) ? input.assignments : []).flatMap((item) => {
    const record = asRecord(item);
    const title = typeof record.title === "string" ? record.title.trim() : "";
    if (!title) return [];
    const rawDue = record.dueDate;
    const dueDate = rawDue === null || rawDue === undefined || rawDue === "" ? null : normalizeIsoDate(rawDue);
    if (rawDue && !dueDate) unreadableDues.push(`${title}("${String(rawDue)}")`);
    return [{ title, dueDate }];
  });
  if (unreadableDues.length > 0) {
    issues.push({ field: "assignments", detail: `과제 마감일을 YYYY-MM-DD로 읽을 수 없어요: ${unreadableDues.join(", ")}` });
  }

  const weightsInput = asRecord(input.gradeWeights);
  const weightValues = (["midterm", "final", "assignment", "other"] as const).map((key) => asWeight(weightsInput[key]));
  let [midterm, final, assignment, other] = weightValues.map((value) => value ?? 0);
  let weightsOk = weightValues.every((value) => value !== null);
  // 0.3처럼 비율을 소수로 준 경우(합이 1 이하) — 퍼센트로 바꾼다.
  const fractionSum = midterm + final + assignment + other;
  if (fractionSum > 0 && fractionSum <= 1) {
    [midterm, final, assignment, other] = [midterm, final, assignment, other].map((value) => Math.round(value * 100));
  }
  const weightSum = midterm + final + assignment + other;
  if (!weightsOk || weightSum > 100 || [midterm, final, assignment, other].some((value) => value > 100)) {
    weightsOk = false;
    issues.push({ field: "gradeWeights", detail: `평가 비율이 숫자가 아니거나 합이 100을 넘어요(합 ${weightSum})` });
  }
  const gradeWeights = weightsOk
    ? { midterm, final, assignment, other }
    : { midterm: 0, final: 0, assignment: 0, other: 0 };

  const badMeetings: string[] = [];
  const seen = new Set<string>();
  const meetings = (Array.isArray(input.meetings) ? input.meetings : []).flatMap((item) => {
    const record = asRecord(item);
    const weekday = typeof record.weekday === "number" ? record.weekday : Number(record.weekday);
    const startTime = normalizeTime(record.startTime);
    const endTime = normalizeTime(record.endTime);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6 || !startTime || !endTime || startTime >= endTime) {
      badMeetings.push(`요일 ${String(record.weekday)} ${String(record.startTime)}~${String(record.endTime)}`);
      return [];
    }
    const key = `${weekday}|${startTime}|${endTime}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ weekday, startTime, endTime }];
  });
  if (badMeetings.length > 0) {
    issues.push({ field: "meetings", detail: `수업 시간을 읽을 수 없어요(요일 0~6, HH:mm, 시작<끝): ${badMeetings.join(", ")}` });
  }

  const course: SyllabusCourse = {
    courseName: typeof input.courseName === "string" && input.courseName.trim() ? input.courseName.trim() : "확인 필요",
    professor: typeof input.professor === "string" && input.professor.trim() ? input.professor.trim() : null,
    midtermDate: issues.some((issue) => issue.field === "midtermDate") ? null : midtermDate,
    finalDate: issues.some((issue) => issue.field === "finalDate") ? null : finalDate,
    assignments,
    gradeWeights,
    weightsConfident: weightsOk && input.weightsConfident === true,
    meetings,
    meetingsConfident: badMeetings.length === 0 && input.meetingsConfident === true,
  };
  return { course, issues };
}

// 다시 물어 받은 답에서, 처음에 문제였던 항목만 가져온다(다른 항목은 처음 답을 그대로 둔다).
// 다시 받은 답에서도 그 항목이 문제면 처음 답의 정리된 값(빈 값)을 그대로 둔다.
export function mergeRetriedFields(
  first: SyllabusCourse,
  firstIssues: SyllabusIssue[],
  retried: SyllabusCourse,
  retriedIssues: SyllabusIssue[]
): SyllabusCourse {
  const fixed = new Set(
    firstIssues.map((issue) => issue.field).filter((field) => !retriedIssues.some((issue) => issue.field === field))
  );
  return {
    ...first,
    midtermDate: fixed.has("midtermDate") ? retried.midtermDate : first.midtermDate,
    finalDate: fixed.has("finalDate") ? retried.finalDate : first.finalDate,
    assignments: fixed.has("assignments") ? retried.assignments : first.assignments,
    gradeWeights: fixed.has("gradeWeights") ? retried.gradeWeights : first.gradeWeights,
    weightsConfident: fixed.has("gradeWeights") ? retried.weightsConfident : first.weightsConfident,
    meetings: fixed.has("meetings") ? retried.meetings : first.meetings,
    meetingsConfident: fixed.has("meetings") ? retried.meetingsConfident : first.meetingsConfident,
  };
}
