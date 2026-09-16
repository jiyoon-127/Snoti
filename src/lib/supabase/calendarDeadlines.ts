import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { CalendarDay } from "@/components/features/semester/MonthCalendar";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

const EXAM_DOT = "bg-rose-400";
const ASSIGNMENT_DOT = "bg-orange-400";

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
    .select("midterm_date, final_date, assignments(due_date)");

  if (error) {
    throw new Error(error.message);
  }

  const examDates = new Set<string>();
  const assignmentDates = new Set<string>();

  for (const course of courses ?? []) {
    if (course.midterm_date) examDates.add(course.midterm_date);
    if (course.final_date) examDates.add(course.final_date);
    for (const assignment of course.assignments ?? []) {
      if (assignment.due_date) assignmentDates.add(assignment.due_date);
    }
  }

  return {
    label: `${month}월`,
    weeks: buildMonthWeeks(year, month, todayIso, examDates, assignmentDates),
  };
}
