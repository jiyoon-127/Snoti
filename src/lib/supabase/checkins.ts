import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

export type FatigueCheckin = { fatigueScore: number; note: string | null };

export async function loadTodayCheckin(supabase: TypedClient): Promise<FatigueCheckin | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data, error } = await supabase
    .from("fatigue_checkins")
    .select("fatigue_score, note")
    .eq("user_id", user.id)
    .eq("checkin_date", todayDateOnly())
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? { fatigueScore: data.fatigue_score, note: data.note } : null;
}

// 하루에 여러 번 체크인해도 unique(user_id, checkin_date) 덕분에 마지막 값으로 덮어써진다.
export async function saveTodayCheckin(
  supabase: TypedClient,
  fatigueScore: number,
  note?: string | null
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase.from("fatigue_checkins").upsert(
    {
      user_id: user.id,
      checkin_date: todayDateOnly(),
      fatigue_score: fatigueScore,
      note: note ?? null,
    },
    { onConflict: "user_id,checkin_date" }
  );

  if (error) {
    throw new Error(error.message);
  }
}
