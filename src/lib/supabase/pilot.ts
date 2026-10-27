import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

export type ExperimentGroup = Database["public"]["Tables"]["profiles"]["Row"]["experiment_group"];

// 파일럿 A/B 실험 그룹(0038_pilot_metrics.sql). 불러오지 못하면 기존 동작(이유 보임)으로 둔다 —
// 실험 때문에 화면이 깨지는 것보다는 실험 데이터 한 건이 섞이는 편이 낫다.
export async function loadExperimentGroup(supabase: TypedClient): Promise<ExperimentGroup> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "reasons_shown";

  const { data } = await supabase
    .from("profiles")
    .select("experiment_group")
    .eq("id", user.id)
    .maybeSingle();

  return data?.experiment_group ?? "reasons_shown";
}

const VISIT_STORAGE_KEY = "snoti:last-visit-date";

// "오늘 앱을 열었다"를 하루 1행으로 남긴다(2주차 재방문율 지표용). 같은 기기에서 하루에 여러 번
// 열어도 요청은 한 번만 보내도록 localStorage에 마지막 기록 날짜를 남겨두고, 다른 기기에서
// 또 열면 unique 제약(user_id, visit_date)에 걸린 중복은 그냥 무시한다. 지표용 부가 기능이라
// 실패해도 화면엔 아무 영향이 없게 조용히 넘어간다.
export async function recordAppVisit(supabase: TypedClient): Promise<void> {
  const today = todayDateOnly();
  try {
    if (window.localStorage.getItem(VISIT_STORAGE_KEY) === today) return;
  } catch {
    // 시크릿 모드 등에서 localStorage가 막혀 있으면 매번 보내도 된다(중복은 DB가 무시).
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { error } = await supabase
    .from("app_visits")
    .upsert({ user_id: user.id, visit_date: today }, { onConflict: "user_id,visit_date", ignoreDuplicates: true });

  if (!error) {
    try {
      window.localStorage.setItem(VISIT_STORAGE_KEY, today);
    } catch {
      // 위와 같은 이유로 무시
    }
  }
}
