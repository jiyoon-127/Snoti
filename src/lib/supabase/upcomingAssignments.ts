import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

export type UpcomingAssignment = {
  id: string;
  title: string;
  dueDate: string;
  courseName: string;
};

const DEFAULT_LIMIT = 5;

// 홈 화면 "다가오는 과제" 섹션용 — 오늘(포함) 이후로 마감인 과제를, 과목 상관없이 마감일 가까운 순으로 모은다.
export async function loadUpcomingAssignments(
  supabase: TypedClient,
  options?: { limit?: number }
): Promise<UpcomingAssignment[]> {
  const limit = options?.limit ?? DEFAULT_LIMIT;
  const todayIso = todayDateOnly();

  const { data: courses, error } = await supabase
    .from("courses")
    .select("name, assignments(id, title, due_date)");

  if (error) {
    throw new Error(error.message);
  }

  const upcoming: UpcomingAssignment[] = [];
  for (const course of courses ?? []) {
    for (const assignment of course.assignments ?? []) {
      if (!assignment.due_date || assignment.due_date < todayIso) continue;
      upcoming.push({
        id: assignment.id,
        title: assignment.title,
        dueDate: assignment.due_date,
        courseName: course.name,
      });
    }
  }

  upcoming.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return upcoming.slice(0, limit);
}
