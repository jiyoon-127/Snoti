import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

export type TodayAssignmentDeadline = {
  id: string;
  title: string;
  courseName: string;
  dueTime: string; // "HH:mm"
};

// 홈 화면 "오늘의 일정" 타임라인용 — 오늘 마감이면서 "시각"까지 정해둔 과제만 모은다.
// 시각이 없는 과제는 타임라인에 줄 세울 기준이 없어서(하루 중 언제인지 모르니) 여기엔 안 올라가고,
// 대신 "다가오는 과제" 목록에는 계속 보인다.
export async function loadTodayAssignmentDeadlines(
  supabase: TypedClient
): Promise<TodayAssignmentDeadline[]> {
  const todayIso = todayDateOnly();

  const { data: courses, error } = await supabase
    .from("courses")
    .select("name, assignments(id, title, due_date, due_time)");

  if (error) {
    throw new Error(error.message);
  }

  const deadlines: TodayAssignmentDeadline[] = [];
  for (const course of courses ?? []) {
    for (const assignment of course.assignments ?? []) {
      if (assignment.due_date !== todayIso || !assignment.due_time) continue;
      deadlines.push({
        id: assignment.id,
        title: assignment.title,
        courseName: course.name,
        dueTime: assignment.due_time.slice(0, 5),
      });
    }
  }

  deadlines.sort((a, b) => a.dueTime.localeCompare(b.dueTime));
  return deadlines;
}
