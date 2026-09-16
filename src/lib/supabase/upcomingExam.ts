import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

export type UpcomingExam = {
  courseName: string;
  examLabel: "중간고사" | "기말고사";
  examDateIso: string;
  daysUntil: number;
  gradeWeightPercent: number;
};

// 시험 며칠 전부터 홈 "시험 준비" 탭을 보여줄지 — 명세 목업(ui_designs/19_exam_plan.png)의
// D-14 기준과 맞췄다. 이 범위 밖이면(=시험 기간이 아니면) 탭 자체가 안 보인다.
const EXAM_PERIOD_WINDOW_DAYS = 14;

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (new Date(`${toIso}T00:00:00Z`).getTime() - new Date(`${fromIso}T00:00:00Z`).getTime()) /
      (24 * 60 * 60 * 1000)
  );
}

// 홈 화면 "시험 준비" 탭용 — 모든 과목의 중간/기말고사 중 가장 가까운 것 하나만 반환한다.
// 시험 기간(EXAM_PERIOD_WINDOW_DAYS) 안에 든 시험이 하나도 없으면 null — 그러면 탭이 숨겨진다.
export async function loadUpcomingExam(supabase: TypedClient): Promise<UpcomingExam | null> {
  const todayIso = todayDateOnly();

  const { data: courses, error } = await supabase
    .from("courses")
    .select("name, midterm_date, final_date, grade_weight_midterm, grade_weight_final");

  if (error) {
    throw new Error(error.message);
  }

  let nearest: UpcomingExam | null = null;

  for (const course of courses ?? []) {
    const candidates: { label: "중간고사" | "기말고사"; date: string | null; weight: number }[] = [
      { label: "중간고사", date: course.midterm_date, weight: course.grade_weight_midterm },
      { label: "기말고사", date: course.final_date, weight: course.grade_weight_final },
    ];

    for (const candidate of candidates) {
      if (!candidate.date || candidate.date < todayIso) continue;
      const daysUntil = daysBetween(todayIso, candidate.date);
      if (daysUntil > EXAM_PERIOD_WINDOW_DAYS) continue;
      if (nearest === null || daysUntil < nearest.daysUntil) {
        nearest = {
          courseName: course.name,
          examLabel: candidate.label,
          examDateIso: candidate.date,
          daysUntil,
          gradeWeightPercent: Math.round(candidate.weight),
        };
      }
    }
  }

  return nearest;
}
