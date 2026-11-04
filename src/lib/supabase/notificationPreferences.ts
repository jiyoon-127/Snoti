import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import {
  effectiveFocusStartDailyLimit,
  FOCUS_START_DEFAULT_DAILY_LIMIT,
  FOCUS_START_IGNORE_LIMIT,
  type FocusStartOutcome,
} from "@/lib/notifications/focusStart";

type TypedClient = SupabaseClient<Database>;

// 설정 화면의 "알림 종류별 끄고 켜기" (기획안 12-c 알림 피로도). 전체 "알림 받기"(푸시 구독)와는
// 별개로, 구독은 켜둔 채 원하는 종류만 끌 수 있다.
export type NotificationPreferences = {
  focusStart: boolean;
  morningSummary: boolean;
  eveningReminder: boolean;
  friends: boolean;
  // 집중 시작 알림을 5번 연속 무시해서 자동으로 꺼진 시각 — 설정 화면에서 이유를 알려준다.
  focusStartAutoOffAt: string | null;
  // 사용자가 고른 집중 시작 알림 하루 개수(1·2·3)
  focusStartDailyLimit: number;
  // 최근 연속으로 무시해서 지금 실제로 보내는 개수 — 고른 개수보다 작으면 설정 화면에서 알려준다.
  focusStartCurrentLimit: number;
};

export type NotificationPreferenceKey = Exclude<
  keyof NotificationPreferences,
  "focusStartAutoOffAt" | "focusStartDailyLimit" | "focusStartCurrentLimit"
>;

const COLUMN_BY_KEY = {
  focusStart: "notify_focus_start",
  morningSummary: "notify_morning_summary",
  eveningReminder: "notify_evening_reminder",
  friends: "notify_friends",
} as const;

async function requireUserId(supabase: TypedClient): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }
  return user.id;
}

export async function loadNotificationPreferences(supabase: TypedClient): Promise<NotificationPreferences | null> {
  const userId = await requireUserId(supabase);
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "notify_focus_start, notify_morning_summary, notify_evening_reminder, notify_friends, focus_start_auto_off_at, focus_start_enabled_at"
    )
    .eq("id", userId)
    .maybeSingle();
  // 0041 마이그레이션 전이면 칸이 없어서 에러가 난다 — 설정 화면 전체가 깨지지 않게 null로 넘긴다.
  if (error || !data) return null;

  // 하루 개수는 0042 칸이라 따로 읽는다 — 마이그레이션 전이면 기본값을 쓴다.
  const [{ data: limitRow }, { data: recentDecided }] = await Promise.all([
    supabase.from("profiles").select("focus_start_daily_limit").eq("id", userId).maybeSingle(),
    supabase
      .from("focus_start_alerts")
      .select("outcome")
      .eq("user_id", userId)
      .in("outcome", ["acted", "ignored"])
      .gte("sent_at", data.focus_start_enabled_at)
      .order("sent_at", { ascending: false })
      .limit(FOCUS_START_IGNORE_LIMIT),
  ]);
  const focusStartDailyLimit = limitRow?.focus_start_daily_limit ?? FOCUS_START_DEFAULT_DAILY_LIMIT;

  return {
    focusStartDailyLimit,
    focusStartCurrentLimit: effectiveFocusStartDailyLimit(
      focusStartDailyLimit,
      (recentDecided ?? []).map((row) => row.outcome as FocusStartOutcome)
    ),
    focusStart: data.notify_focus_start,
    morningSummary: data.notify_morning_summary,
    eveningReminder: data.notify_evening_reminder,
    friends: data.notify_friends,
    focusStartAutoOffAt: data.focus_start_auto_off_at,
  };
}

export async function updateNotificationPreference(
  supabase: TypedClient,
  key: NotificationPreferenceKey,
  enabled: boolean
): Promise<void> {
  const userId = await requireUserId(supabase);
  const update: Database["public"]["Tables"]["profiles"]["Update"] = { [COLUMN_BY_KEY[key]]: enabled };
  // 집중 시작 알림을 다시 켜면 "무시 5번"을 처음부터 다시 센다.
  if (key === "focusStart" && enabled) {
    update.focus_start_enabled_at = new Date().toISOString();
    update.focus_start_auto_off_at = null;
  }
  if (key === "focusStart" && !enabled) {
    update.focus_start_auto_off_at = null;
  }
  const { error } = await supabase.from("profiles").update(update).eq("id", userId);
  if (error) throw new Error(error.message);
}

// 집중 시작 알림 하루 개수(1·2·3)를 바꾼다.
export async function updateFocusStartDailyLimit(supabase: TypedClient, limit: number): Promise<void> {
  const userId = await requireUserId(supabase);
  const { error } = await supabase.from("profiles").update({ focus_start_daily_limit: limit }).eq("id", userId);
  if (error) throw new Error(error.message);
}

// 집중 모드를 열면, 그 공부에 보낸 집중 시작 알림이 있었다면 "반응함"으로 기록한다.
// 알림을 눌러서 들어왔는지(fromAlert)도 같이 남긴다. 부가 기록이라 실패해도 화면엔 영향이 없다.
export async function markFocusStartAlertActed(
  supabase: TypedClient,
  blockId: string,
  fromAlert: boolean
): Promise<void> {
  await supabase
    .from("focus_start_alerts")
    .update({ acted_at: new Date().toISOString(), opened_from_alert: fromAlert })
    .eq("block_id", blockId)
    .eq("outcome", "pending")
    .is("acted_at", null);
}
