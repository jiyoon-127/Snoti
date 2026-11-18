import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

export type UpcomingAssignment = {
  id: string;
  title: string;
  dueDate: string;
  dueTime: string; // "HH:mm" — 시각이 없으면 23:59로 본다(과제 저장 기본값 defaultDueTime과 같다)
  courseName: string;
};

const DEFAULT_LIMIT = 5;
const DEFAULT_DUE_TIME = "23:59";

// 홈 화면 "다가오는 과제" 섹션용 — 오늘(포함) 이후로 마감이고 아직 완료 표시 안 한 과제를,
// 과목 상관없이 마감일 가까운 순으로 모은다.
export async function loadUpcomingAssignments(
  supabase: TypedClient,
  options?: { limit?: number }
): Promise<UpcomingAssignment[]> {
  const limit = options?.limit ?? DEFAULT_LIMIT;
  const todayIso = todayDateOnly();

  const { data: courses, error } = await supabase
    .from("courses")
    .select("name, assignments(id, title, due_date, due_time, is_completed)");

  if (error) {
    throw new Error(error.message);
  }

  const upcoming: UpcomingAssignment[] = [];
  for (const course of courses ?? []) {
    for (const assignment of course.assignments ?? []) {
      if (assignment.is_completed) continue;
      if (!assignment.due_date || assignment.due_date < todayIso) continue;
      upcoming.push({
        id: assignment.id,
        title: assignment.title,
        dueDate: assignment.due_date,
        dueTime: assignment.due_time?.slice(0, 5) ?? DEFAULT_DUE_TIME,
        courseName: course.name,
      });
    }
  }

  upcoming.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.dueTime.localeCompare(b.dueTime));
  return upcoming.slice(0, limit);
}

export type AssignmentListItem = {
  id: string;
  title: string;
  dueDate: string | null;
  courseId: string;
  courseName: string;
};

// "과제 모아보기" 화면용 — 지난(마감 이미 지난) 과제와 완료 표시한 과제는 빼고, 다가오는 과제
// +마감일 없는 과제를 모은다(다가오는 것만 limit개로 자르는 loadUpcomingAssignments와 달리
// 여기선 개수 제한이 없다).
// 마감일 가까운 순으로 정렬하고, 마감일이 없는 과제는 맨 뒤로 보낸다.
export async function loadAllAssignments(supabase: TypedClient): Promise<AssignmentListItem[]> {
  const todayIso = todayDateOnly();

  const { data: courses, error } = await supabase
    .from("courses")
    .select("id, name, assignments(id, title, due_date, is_completed)");

  if (error) {
    throw new Error(error.message);
  }

  const items: AssignmentListItem[] = [];
  for (const course of courses ?? []) {
    for (const assignment of course.assignments ?? []) {
      if (assignment.is_completed) continue;
      if (assignment.due_date && assignment.due_date < todayIso) continue;
      items.push({
        id: assignment.id,
        title: assignment.title,
        dueDate: assignment.due_date,
        courseId: course.id,
        courseName: course.name,
      });
    }
  }

  items.sort((a, b) => {
    if (!a.dueDate && !b.dueDate) return 0;
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  });

  return items;
}
