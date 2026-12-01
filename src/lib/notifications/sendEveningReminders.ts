import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { calculateStreakDays } from "@/lib/supabase/streak";
import { isStillActionableMissed, MISSED_LOOKBACK_DAYS } from "@/lib/supabase/missedStudy";
import type { DailyReminderPayload } from "@/lib/notifications/messageFor";
import { countUnreadFriendNotifications } from "@/lib/notifications/friendDigest";
import { eveningReminderDay } from "@/lib/notifications/eveningReminder";

type TypedClient = SupabaseClient<Database>;

// 저녁 리마인더 — 5분마다 도는 집중 시작 알림 크론(focus-start)이 함께 부른다. 사람마다 잠들기 30분 전
// (eveningReminder.ts)에 한 번 보낸다.
// 그날 아직 아무 공부도 안 했으면 보내고, 어제까지 이어온 스트릭이 있으면 "🔥 5일째 이어가는 중! 오늘 하나만
// 하면 유지돼요"로 보낸다 (기획안 9-f 스트릭 유지 알림 — 따로 알림을 늘리지 않고 이 리마인더 하나로 합쳤다).
// 그날 아침 8시 이후 온 친구 알림("👋 친구 알림 N개"), 시간이 지나도록 안 한 공부("📌 남은 공부 N개")도
// 여기에 묶는다 — 공부 리마인더를 안 보내는 날이라도 둘 중 하나가 있으면 그것만 담아 하나 보낸다.
// 남은 공부는 아침에 보면 기분이 상할 수 있어서 하루를 마무리하는 이 알림에 "새 시간을 찾아드릴게요"로 넣는다.
const STREAK_LOOKBACK_DAYS = 60;
// 같은 하루 몫을 두 번 보내지 않게 — 보낼 시각은 하루에 한 번이라 최근 12시간 안에 보냈으면 건너뛴다.
const ALREADY_REMINDED_HOURS = 12;
const HOUR_MS = 60 * 60 * 1000;

function addDays(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function kstDateOf(iso: string): string {
  return new Date(Date.parse(iso) + 9 * HOUR_MS).toISOString().slice(0, 10);
}

export async function sendEveningReminders(
  supabase: TypedClient,
  nowIso: string
): Promise<{ remindersSent: number; checkedUsers: number }> {
  const { data: profiles, error: profilesError } = await supabase.from("profiles").select("id, bedtime");
  if (profilesError) throw new Error(profilesError.message);

  // 지금 보낼 차례인 사람만 본다 — 대부분의 5분 실행에서는 아무도 없어서 여기서 끝난다.
  const dayByUser = new Map<string, string>();
  for (const profile of profiles ?? []) {
    const day = eveningReminderDay(nowIso, profile.bedtime);
    if (day) dayByUser.set(profile.id, day);
  }
  if (dayByUser.size === 0) return { remindersSent: 0, checkedUsers: 0 };

  const userIds = [...dayByUser.keys()];
  const days = [...new Set(dayByUser.values())].sort();
  const earliestDay = days[0];
  const latestDay = days[days.length - 1];
  const nowMs = Date.parse(nowIso);

  const [activity, dayBlocks, alreadyReminded, missedBlocks] = await Promise.all([
    supabase
      .from("streak_activity")
      .select("user_id, activity_date")
      .in("user_id", userIds)
      .gte("activity_date", addDays(earliestDay, -STREAK_LOOKBACK_DAYS))
      .lte("activity_date", latestDay),
    supabase
      .from("schedule_blocks")
      .select("user_id, starts_at")
      .in("user_id", userIds)
      .eq("tone", "study")
      .gte("starts_at", `${earliestDay}T00:00:00+09:00`)
      .lte("starts_at", `${latestDay}T23:59:59+09:00`),
    supabase
      .from("notifications")
      .select("user_id")
      .in("user_id", userIds)
      .eq("type", "daily_reminder")
      .gte("created_at", new Date(nowMs - ALREADY_REMINDED_HOURS * HOUR_MS).toISOString()),
    // 홈의 "못 한 공부" 카드(loadMissedStudyBlocks)와 같은 기준 — 최근 7일 안에 끝났는데 아직 "예정"인 공부.
    supabase
      .from("schedule_blocks")
      .select("user_id, assignment:assignments!schedule_blocks_assignment_id_fkey(due_date, due_time, is_completed)")
      .in("user_id", userIds)
      .eq("tone", "study")
      .eq("status", "scheduled")
      .lte("ends_at", nowIso)
      .gt("ends_at", new Date(nowMs - MISSED_LOOKBACK_DAYS * 24 * HOUR_MS).toISOString()),
  ]);
  for (const result of [activity, dayBlocks, alreadyReminded, missedBlocks]) {
    if (result.error) throw new Error(result.error.message);
  }

  const activeDatesByUser = new Map<string, Set<string>>();
  for (const row of activity.data ?? []) {
    const dates = activeDatesByUser.get(row.user_id) ?? new Set<string>();
    dates.add(row.activity_date);
    activeDatesByUser.set(row.user_id, dates);
  }
  const plannedDays = new Set((dayBlocks.data ?? []).map((row) => `${row.user_id}|${kstDateOf(row.starts_at)}`));
  const remindedUsers = new Set((alreadyReminded.data ?? []).map((row) => row.user_id));
  const missedCounts = new Map<string, number>();
  for (const row of missedBlocks.data ?? []) {
    const assignment = row.assignment as unknown as Parameters<typeof isStillActionableMissed>[0];
    if (!isStillActionableMissed(assignment, nowIso)) continue;
    missedCounts.set(row.user_id, (missedCounts.get(row.user_id) ?? 0) + 1);
  }
  // 친구 알림은 그 하루 아침 8시 이후 온 것만 센다(아침 요약이 그 전 것을 이미 알렸다).
  const friendCountsByDay = new Map<string, Map<string, number>>();
  for (const day of days) {
    friendCountsByDay.set(day, await countUnreadFriendNotifications(supabase, `${day}T08:00:00+09:00`));
  }

  let remindersSent = 0;
  for (const [userId, day] of dayByUser) {
    if (remindedUsers.has(userId)) continue;
    const activeDates = activeDatesByUser.get(userId) ?? new Set<string>();
    const { currentStreakDays } = calculateStreakDays(activeDates, day);
    // 그날 이미 했으면 공부 리마인더는 안 보낸다. 스트릭도 그날 계획도 없으면 보낼 이유가 없다.
    const studyReminder =
      !activeDates.has(day) && (currentStreakDays > 0 || plannedDays.has(`${userId}|${day}`));
    const friendCount = friendCountsByDay.get(day)?.get(userId) ?? 0;
    const missedCount = missedCounts.get(userId) ?? 0;
    if (!studyReminder && friendCount === 0 && missedCount === 0) continue;

    const payload: DailyReminderPayload = {
      streakDays: currentStreakDays,
      ...(friendCount > 0 ? { friendCount } : {}),
      ...(missedCount > 0 ? { missedCount } : {}),
      ...(studyReminder ? {} : { studyReminder: false }),
    };
    const { error: insertError } = await supabase
      .from("notifications")
      .insert({ user_id: userId, type: "daily_reminder", payload });
    if (!insertError) remindersSent += 1;
  }

  return { remindersSent, checkedUsers: dayByUser.size };
}
