import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { CalendarDay } from "@/components/features/semester/MonthCalendar";
import { todayDateOnly } from "@/lib/scheduling/format";
import { MIDTERM_SUBSTITUTE_TITLE, FINAL_SUBSTITUTE_TITLE } from "@/lib/scheduling/examSubstitute";

type TypedClient = SupabaseClient<Database>;

const EXAM_DOT = "bg-rose-400";
// 과제 마감 점도, 일별 캘린더에서 "이건 마감이다"를 표시할 때 쓰는 것과 같은 보라색으로 맞춘다 —
// 전에 쓰던 주황색이 시험(장미색)이랑 작은 점으로 보면 너무 비슷해서 구분이 잘 안 됐다.
const ASSIGNMENT_DOT = "bg-violet-400";

export const CALENDAR_LEGEND = [
  { colorClass: EXAM_DOT, label: "시험" },
  { colorClass: ASSIGNMENT_DOT, label: "과제" },
];

export type MonthCalendarData = { label: string; weeks: CalendarDay[][] };

function buildMonthWeeks(
  year: number,
  month: number, // 1~12
  todayIso: string,
  examDates: Set<string>,
  assignmentDates: Set<string>
): CalendarDay[][] {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=일 ... 6=토
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const cells: CalendarDay[] = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= daysInMonth; day++) {
    const dateIso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dotColorClass = examDates.has(dateIso)
      ? EXAM_DOT
      : assignmentDates.has(dateIso)
        ? ASSIGNMENT_DOT
        : undefined;
    cells.push({ date: day, isToday: dateIso === todayIso, dotColorClass });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: CalendarDay[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

// 지정한 달(생략하면 오늘이 속한 달)의 시험(중간/기말)·과제 마감일을 실제 courses/assignments에서
// 모아 MonthCalendar가 바로 그릴 수 있는 주 단위 dot 데이터로 만든다.
export async function loadMonthDeadlines(
  supabase: TypedClient,
  target?: { year: number; month: number }
): Promise<MonthCalendarData> {
  const todayIso = todayDateOnly();
  const [year, month] = target
    ? [target.year, target.month]
    : todayIso.split("-").map(Number);

  const { data: courses, error } = await supabase
    .from("courses")
    .select("midterm_date, final_date, assignments(title, due_date)");

  if (error) {
    throw new Error(error.message);
  }

  const examDates = new Set<string>();
  const assignmentDates = new Set<string>();

  for (const course of courses ?? []) {
    if (course.midterm_date) examDates.add(course.midterm_date);
    if (course.final_date) examDates.add(course.final_date);
    for (const assignment of course.assignments ?? []) {
      if (!assignment.due_date) continue;
      // 시험 대신 과제로 대체한 경우(ExamDateField) — 실제론 시험 자리라 과제가 아니라 시험으로 센다.
      const isExamSubstitute =
        assignment.title === MIDTERM_SUBSTITUTE_TITLE || assignment.title === FINAL_SUBSTITUTE_TITLE;
      (isExamSubstitute ? examDates : assignmentDates).add(assignment.due_date);
    }
  }

  return {
    label: `${month}월`,
    weeks: buildMonthWeeks(year, month, todayIso, examDates, assignmentDates),
  };
}

export type DueAssignment = {
  id: string;
  title: string;
  dueTime: string | null;
  courseId: string | null;
  courseName: string | null;
  possibleDuplicateOfId: string | null;
  possibleDuplicateOfTitle: string | null;
};

// 일별 캘린더 맨 위에 "오늘 마감" 카드로 따로 보여줄 과제들 — schedule_blocks를 거치지 않고
// assignments.due_date를 직접 보기 때문에, 캘린더로 안 가져온(직접 입력한) 과제도 빠짐없이 뜬다.
// possible_duplicate_of_assignment_id도 같이 가져와서, 같은 날짜에 겹치는 과제가 있으면
// 과목 상세까지 안 가도 여기서 바로 "같은 과제일 수도 있어요"를 띄울 수 있게 한다.
//
// 상대방 과제 제목은 PostgREST embed(assignments!possible_duplicate_of_assignment_id(title))로
// 한 번에 가져오려 했지만, 자기참조 관계라 PostgREST가 방향을 반대로(나를 가리키는 행들) 해석해서
// 엉뚱한 쪽 제목이 나오는 걸 확인했다 — 그래서 따로 한 번 더 조회해서 직접 매칭한다.
export async function loadAssignmentsDueOn(
  supabase: TypedClient,
  dateIso: string
): Promise<DueAssignment[]> {
  const { data, error } = await supabase
    .from("assignments")
    .select("id, title, due_time, course_id, courses(name), possible_duplicate_of_assignment_id")
    .eq("due_date", dateIso)
    .order("due_time", { ascending: true, nullsFirst: false });

  if (error) {
    throw new Error(error.message);
  }

  // 시험 대신 과제로 대체한 건 여기(과제 마감) 말고 빨간 "시험" 카드 쪽에서 보여준다 —
  // loadExamsDueOn 참고.
  const rows = (data ?? []).filter(
    (row) => row.title !== MIDTERM_SUBSTITUTE_TITLE && row.title !== FINAL_SUBSTITUTE_TITLE
  );
  const duplicateTargetIds = [...new Set(rows.map((r) => r.possible_duplicate_of_assignment_id).filter((id): id is string => Boolean(id)))];
  const titleById = new Map<string, string>();
  if (duplicateTargetIds.length > 0) {
    const { data: targets, error: targetsError } = await supabase
      .from("assignments")
      .select("id, title")
      .in("id", duplicateTargetIds);
    if (targetsError) {
      throw new Error(targetsError.message);
    }
    for (const target of targets ?? []) {
      titleById.set(target.id, target.title);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    dueTime: row.due_time?.slice(0, 5) ?? null,
    courseId: row.course_id,
    courseName: (row.courses as { name: string } | null)?.name ?? null,
    possibleDuplicateOfId: row.possible_duplicate_of_assignment_id,
    possibleDuplicateOfTitle: row.possible_duplicate_of_assignment_id
      ? (titleById.get(row.possible_duplicate_of_assignment_id) ?? null)
      : null,
  }));
}

export type CourseDeadline = { dateIso: string; courseId: string };

// 주별 캘린더 날짜 칸에 "그 과목 마감일이면 그 과목 색 동그라미"를 띄우기 위한 원본 데이터.
// WeekGrid는 어차피 courseColorIndexById로 과목마다 고정된 색을 쓰고 있으니, 여기서는
// 과목별 상세 정보 없이 날짜-과목id 쌍만 모아서 넘긴다(색 계산은 WeekGrid에서 그대로 재사용).
export async function loadCourseDeadlinesInRange(
  supabase: TypedClient,
  from: string,
  to: string
): Promise<CourseDeadline[]> {
  const { data, error } = await supabase
    .from("assignments")
    .select("due_date, course_id")
    .gte("due_date", from)
    .lte("due_date", to)
    .not("course_id", "is", null);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? [])
    .filter((row): row is { due_date: string; course_id: string } => Boolean(row.due_date && row.course_id))
    .map((row) => ({ dateIso: row.due_date, courseId: row.course_id }));
}

export type DueExam = {
  courseId: string;
  courseName: string;
  kind: "midterm" | "final";
  examLabel: "중간고사" | "기말고사";
  gradeWeightPercent: number;
  // 과제로 대체된 시험이면 그 과제 id — 눌렀을 때 시험 플랜 화면 대신 과제 수정 화면으로 보낸다.
  assignmentId: string | null;
};

// 일별 캘린더 맨 위에 "오늘 시험" 카드로 따로 보여줄 시험들 — 진짜 시험 날짜(courses.midterm_date/
// final_date)와, 시험 대신 과제로 대체한 경우(그 대체 과제의 마감일) 둘 다 포함한다.
export async function loadExamsDueOn(supabase: TypedClient, dateIso: string): Promise<DueExam[]> {
  const [examCoursesResult, substitutesResult] = await Promise.all([
    supabase
      .from("courses")
      .select("id, name, midterm_date, final_date, grade_weight_midterm, grade_weight_final")
      .or(`midterm_date.eq.${dateIso},final_date.eq.${dateIso}`),
    supabase
      .from("assignments")
      .select("id, title, course_id, courses(name, grade_weight_midterm, grade_weight_final)")
      .eq("due_date", dateIso)
      .in("title", [MIDTERM_SUBSTITUTE_TITLE, FINAL_SUBSTITUTE_TITLE]),
  ]);

  if (examCoursesResult.error) {
    throw new Error(examCoursesResult.error.message);
  }
  if (substitutesResult.error) {
    throw new Error(substitutesResult.error.message);
  }

  const exams: DueExam[] = [];
  for (const course of examCoursesResult.data ?? []) {
    if (course.midterm_date === dateIso) {
      exams.push({
        courseId: course.id,
        courseName: course.name,
        kind: "midterm",
        examLabel: "중간고사",
        gradeWeightPercent: course.grade_weight_midterm,
        assignmentId: null,
      });
    }
    if (course.final_date === dateIso) {
      exams.push({
        courseId: course.id,
        courseName: course.name,
        kind: "final",
        examLabel: "기말고사",
        gradeWeightPercent: course.grade_weight_final,
        assignmentId: null,
      });
    }
  }

  for (const row of substitutesResult.data ?? []) {
    const isMidterm = row.title === MIDTERM_SUBSTITUTE_TITLE;
    const course = row.courses as { name: string; grade_weight_midterm: number; grade_weight_final: number } | null;
    exams.push({
      courseId: row.course_id,
      courseName: course?.name ?? "",
      kind: isMidterm ? "midterm" : "final",
      examLabel: isMidterm ? "중간고사" : "기말고사",
      gradeWeightPercent: (isMidterm ? course?.grade_weight_midterm : course?.grade_weight_final) ?? 0,
      assignmentId: row.id,
    });
  }

  return exams;
}
