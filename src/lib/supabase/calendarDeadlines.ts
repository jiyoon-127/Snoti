import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { CalendarDay } from "@/components/features/semester/MonthCalendar";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

// 시험은 차분한 초록색(globals.css의 exam 색, 홈 시험 카드와 같은 색). 과목 색과 달리 "종류"를 나타낸다.
const EXAM_DOT = "bg-exam-500";
// 과제 마감 점도, 일별 캘린더에서 "이건 마감이다"를 표시할 때 쓰는 것과 같은 보라색으로 맞춘다 —
// 전에 쓰던 주황색이 시험(당시 장미색)이랑 작은 점으로 보면 너무 비슷해서 구분이 잘 안 됐다.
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
  examCounts: Map<string, number>,
  assignmentCounts: Map<string, number>
): CalendarDay[][] {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0=일 ... 6=토
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const cells: CalendarDay[] = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= daysInMonth; day++) {
    const dateIso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    // 시험이 2개면 점도 2개, 시험 1개+과제 1개면 초록색 1개+보라색 1개 — 같은 날 겹친 개수를
    // 한눈에 구별할 수 있게 겹쳐서 하나로 안 합치고 개수만큼 나란히 찍는다.
    const dotColorClasses = [
      ...Array(examCounts.get(dateIso) ?? 0).fill(EXAM_DOT),
      ...Array(assignmentCounts.get(dateIso) ?? 0).fill(ASSIGNMENT_DOT),
    ];
    cells.push({
      date: day,
      isToday: dateIso === todayIso,
      dotColorClasses: dotColorClasses.length > 0 ? dotColorClasses : undefined,
    });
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

  const examCounts = new Map<string, number>();
  const assignmentCounts = new Map<string, number>();
  const bump = (counts: Map<string, number>, dateIso: string) =>
    counts.set(dateIso, (counts.get(dateIso) ?? 0) + 1);

  for (const course of courses ?? []) {
    if (course.midterm_date) bump(examCounts, course.midterm_date);
    if (course.final_date) bump(examCounts, course.final_date);
    for (const assignment of course.assignments ?? []) {
      if (!assignment.due_date) continue;
      bump(assignmentCounts, assignment.due_date);
    }
  }

  return {
    label: `${month}월`,
    weeks: buildMonthWeeks(year, month, todayIso, examCounts, assignmentCounts),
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

  const rows = data ?? [];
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
};

// 일별 캘린더 맨 위에 "오늘 시험" 카드로 따로 보여줄 시험들 — 실제 시험 날짜(courses.midterm_date/
// final_date)만 포함한다. 시험 대신 과제로 대체한 경우는 그냥 "오늘 마감" 과제 카드 쪽에서 보여준다.
export async function loadExamsDueOn(supabase: TypedClient, dateIso: string): Promise<DueExam[]> {
  const { data, error } = await supabase
    .from("courses")
    .select("id, name, midterm_date, final_date, grade_weight_midterm, grade_weight_final")
    .or(`midterm_date.eq.${dateIso},final_date.eq.${dateIso}`);

  if (error) {
    throw new Error(error.message);
  }

  const exams: DueExam[] = [];
  for (const course of data ?? []) {
    if (course.midterm_date === dateIso) {
      exams.push({
        courseId: course.id,
        courseName: course.name,
        kind: "midterm",
        examLabel: "중간고사",
        gradeWeightPercent: course.grade_weight_midterm,
      });
    }
    if (course.final_date === dateIso) {
      exams.push({
        courseId: course.id,
        courseName: course.name,
        kind: "final",
        examLabel: "기말고사",
        gradeWeightPercent: course.grade_weight_final,
      });
    }
  }

  return exams;
}
