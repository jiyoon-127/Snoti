import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// 스펙 #12의 duration_correction_factor와 같은 철학: 표본이 이 정도는 쌓여야
// "이 과목은 평균적으로 이만큼 어렵다"고 믿을 만하다고 보고 반영한다.
const MIN_SAMPLE_SIZE = 3;

// course_id별 체감 난이도(1~3) 평균을 계산한다. 표본이 부족한 과목은 결과에서 제외한다
// (호출하는 쪽에서 map.get(courseId)가 undefined면 보정 없이 기존 로직대로 동작하면 된다).
export async function loadCourseDifficulty(
  supabase: TypedClient
): Promise<Map<string, number>> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("course_id, perceived_difficulty")
    .eq("user_id", user.id)
    .not("course_id", "is", null)
    .not("perceived_difficulty", "is", null);

  if (error) {
    throw new Error(error.message);
  }

  const sums = new Map<string, { total: number; count: number }>();
  for (const row of data ?? []) {
    if (!row.course_id || row.perceived_difficulty === null) continue;
    const entry = sums.get(row.course_id) ?? { total: 0, count: 0 };
    entry.total += row.perceived_difficulty;
    entry.count += 1;
    sums.set(row.course_id, entry);
  }

  const averages = new Map<string, number>();
  for (const [courseId, { total, count }] of sums) {
    if (count < MIN_SAMPLE_SIZE) continue;
    averages.set(courseId, total / count);
  }

  return averages;
}

// 평균 체감 난이도가 높은 과목은 학습 시간을 좀 더 넉넉히 잡아준다.
export function difficultyMinutesMultiplier(avgDifficulty: number | undefined): number {
  if (avgDifficulty === undefined) return 1;
  return avgDifficulty >= 2.5 ? 1.2 : 1;
}
