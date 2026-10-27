import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// 홈의 "시작하기" 카드용 — 처음 가입한 사람이 AI 일정을 받으려면 최소한 학기 기간과 과목이
// 있어야 해서, 그 두 가지가 됐는지만 가볍게 확인한다(과목은 개수만 센다).
export type GettingStartedStatus = { hasSemester: boolean; hasCourses: boolean };

export async function loadGettingStartedStatus(supabase: TypedClient): Promise<GettingStartedStatus> {
  const [semesterResult, courseResult] = await Promise.all([
    supabase.from("semesters").select("id").eq("is_current", true).limit(1),
    supabase.from("courses").select("id", { count: "exact", head: true }),
  ]);

  if (semesterResult.error) throw new Error(semesterResult.error.message);
  if (courseResult.error) throw new Error(courseResult.error.message);

  return {
    hasSemester: (semesterResult.data ?? []).length > 0,
    hasCourses: (courseResult.count ?? 0) > 0,
  };
}
