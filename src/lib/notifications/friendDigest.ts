import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { BATCHED_PUSH_TYPES } from "@/lib/notifications/messageFor";

type TypedClient = SupabaseClient<Database>;

// 친구 알림 묶음 — 친구 요청·수락은 웹훅에서 바로 푸시하지 않고(알림함에는 바로 쌓인다), 아침 8시 요약과
// 저녁 리마인더(잠들기 30분 전)가 "👋 친구 알림 N개"로 대신 알린다. 아침은 전날 저녁 리마인더 시각 이후,
// 저녁은 그날 아침 8시 이후 온 것만 세서 같은 알림을 두 번 세지 않는다. 그 사이 알림함에서 이미 읽은 건
// 빼고, 설정에서 친구 알림을 끈 사람은 세지 않는다.
// sinceForUser를 주면 사람마다 그 시각 이후 것만 센다(저녁 리마인더 시각이 사람마다 달라서) — 이때
// sinceIso는 모든 사람의 기준 중 가장 이른 시각이어야 한다.
export async function countUnreadFriendNotifications(
  supabase: TypedClient,
  sinceIso: string,
  sinceForUser?: (userId: string) => number
): Promise<Map<string, number>> {
  const [{ data: rows, error }, { data: optedOut, error: optedOutError }] = await Promise.all([
    supabase
      .from("notifications")
      .select("user_id, created_at")
      .in("type", [...BATCHED_PUSH_TYPES])
      .eq("is_read", false)
      .gte("created_at", sinceIso),
    supabase.from("profiles").select("id").eq("notify_friends", false),
  ]);
  if (error) throw new Error(error.message);
  if (optedOutError) throw new Error(optedOutError.message);

  const optedOutIds = new Set((optedOut ?? []).map((profile) => profile.id));
  const counts = new Map<string, number>();
  for (const row of rows ?? []) {
    if (optedOutIds.has(row.user_id)) continue;
    if (sinceForUser && Date.parse(row.created_at) < sinceForUser(row.user_id)) continue;
    counts.set(row.user_id, (counts.get(row.user_id) ?? 0) + 1);
  }
  return counts;
}
