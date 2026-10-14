import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { todayDateOnly } from "@/lib/scheduling/format";
import { MIDTERM_SUBSTITUTE_TITLE, FINAL_SUBSTITUTE_TITLE } from "@/lib/scheduling/examSubstitute";
import { EXAM_PERIOD_WINDOW_DAYS } from "@/lib/supabase/upcomingExam";

type TypedClient = SupabaseClient<Database>;

export type ExamHubEntry = {
  courseId: string;
  courseName: string;
  kind: "midterm" | "final";
  examLabel: "중간고사" | "기말고사";
  isSubstituted: boolean;
  // 과제로 대체된 경우에만 — 눌렀을 때 /assignments/[assignmentId]로 보내기 위함.
  assignmentId: string | null;
  dueDate: string;
  dueTime: string | null;
  gradeWeightPercent: number;
  daysUntil: number;
};

function diffDays(fromIso: string, toIso: string): number {
  return Math.round(
    (new Date(`${toIso}T00:00:00Z`).getTime() - new Date(`${fromIso}T00:00:00Z`).getTime()) /
      (24 * 60 * 60 * 1000)
  );
}

// "시험" 탭용 — 과목마다 "지금 당장 준비해야 할 시험 하나"만 고른다: 중간고사 기간(오늘이 중간고사
// 날짜 이전)이면 중간고사(또는 그 대체 과제), 중간고사가 지났으면 기말고사(또는 그 대체 과제).
// 둘 다 지났으면(또는 둘 다 없으면) 그 과목은 목록에서 빠진다. 홈 화면 "시험 준비" 카드(upcomingExam.ts)
// 와 똑같이 EXAM_PERIOD_WINDOW_DAYS 안에 든 시험만 보여준다 — 안 그러면 중간고사가 없는 과목은
// 학기 시작하자마자 (몇 달 뒤) 기말고사가 "지금 준비해야 할 시험"으로 바로 떠버린다.
export async function loadExamHubEntries(supabase: TypedClient): Promise<ExamHubEntry[]> {
  const todayIso = todayDateOnly();

  const { data: courses, error } = await supabase
    .from("courses")
    .select(
      "id, name, midterm_date, final_date, grade_weight_midterm, grade_weight_final, assignments(id, title, due_date, due_time)"
    );

  if (error) {
    throw new Error(error.message);
  }

  const entries: ExamHubEntry[] = [];

  for (const course of courses ?? []) {
    const assignments = course.assignments ?? [];
    const midtermSub = assignments.find((a) => a.title === MIDTERM_SUBSTITUTE_TITLE) ?? null;
    const finalSub = assignments.find((a) => a.title === FINAL_SUBSTITUTE_TITLE) ?? null;
    const midtermDue = course.midterm_date ?? midtermSub?.due_date ?? null;
    const finalDue = course.final_date ?? finalSub?.due_date ?? null;

    if (midtermDue && todayIso <= midtermDue) {
      const daysUntil = diffDays(todayIso, midtermDue);
      if (daysUntil <= EXAM_PERIOD_WINDOW_DAYS) {
        entries.push({
          courseId: course.id,
          courseName: course.name,
          kind: "midterm",
          examLabel: "중간고사",
          isSubstituted: Boolean(midtermSub),
          assignmentId: midtermSub?.id ?? null,
          dueDate: midtermDue,
          dueTime: midtermSub?.due_time?.slice(0, 5) ?? null,
          gradeWeightPercent: course.grade_weight_midterm,
          daysUntil,
        });
      }
    } else if (finalDue && todayIso <= finalDue) {
      const daysUntil = diffDays(todayIso, finalDue);
      if (daysUntil <= EXAM_PERIOD_WINDOW_DAYS) {
        entries.push({
          courseId: course.id,
          courseName: course.name,
          kind: "final",
          examLabel: "기말고사",
          isSubstituted: Boolean(finalSub),
          assignmentId: finalSub?.id ?? null,
          dueDate: finalDue,
          dueTime: finalSub?.due_time?.slice(0, 5) ?? null,
          gradeWeightPercent: course.grade_weight_final,
          daysUntil,
        });
      }
    }
  }

  entries.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return entries;
}
