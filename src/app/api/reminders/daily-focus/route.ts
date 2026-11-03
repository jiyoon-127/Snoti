import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateStreakDays } from "@/lib/supabase/streak";
import type { DailyReminderPayload } from "@/lib/notifications/messageFor";
import { countUnreadFriendNotifications } from "@/lib/notifications/friendDigest";

export const runtime = "nodejs";

// 저녁 리마인더 — Vercel Cron이 매일 밤 9시(KST)에 한 번 호출한다.
// 오늘 아직 아무 공부도 안 한 사람에게만 보내고, 어제까지 이어온 스트릭이 있으면
// "🔥 5일째 이어가는 중! 오늘 하나만 하면 유지돼요"로 보낸다 (기획안 9-f 스트릭 유지 알림 — 따로
// 알림을 늘리지 않고 이 리마인더 하나로 합쳤다). 스트릭도 없고 오늘 잡힌 공부도 없으면 보내지 않는다.
// 그날 아침 8시 이후 온 친구 알림도 여기에 "👋 친구 알림 N개"로 묶는다 — 공부 리마인더를 안 보내는
// 날이라도 친구 소식이 있으면 그것만 담아 하나 보낸다.
// 사용자 세션이 없는 서버-서버 호출이라 service role 클라이언트가 필요하다.
const CRON_SECRET = process.env.CRON_SECRET;
const STREAK_LOOKBACK_DAYS = 60;

function todayKstDateOnly(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Vercel Cron은 항상 GET으로 호출한다(auto-sync/route.ts와 같은 패턴) — POST는 그대로 두고
// GET에서 같은 로직을 타도록 별칭을 추가한다.
export async function POST(request: Request) {
  if (CRON_SECRET) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const supabase = createAdminClient();
  const today = todayKstDateOnly();

  const [activity, todayBlocks, alreadyReminded] = await Promise.all([
    supabase
      .from("streak_activity")
      .select("user_id, activity_date")
      .gte("activity_date", addDaysIso(today, -STREAK_LOOKBACK_DAYS))
      .lte("activity_date", today),
    supabase
      .from("schedule_blocks")
      .select("user_id")
      .eq("tone", "study")
      .gte("starts_at", `${today}T00:00:00+09:00`)
      .lte("starts_at", `${today}T23:59:59+09:00`),
    supabase
      .from("notifications")
      .select("user_id")
      .eq("type", "daily_reminder")
      .gte("created_at", `${today}T00:00:00+09:00`),
  ]);

  for (const result of [activity, todayBlocks, alreadyReminded]) {
    if (result.error) {
      return NextResponse.json({ error: result.error.message }, { status: 500 });
    }
  }

  const activeDatesByUser = new Map<string, Set<string>>();
  for (const row of activity.data ?? []) {
    const dates = activeDatesByUser.get(row.user_id) ?? new Set<string>();
    dates.add(row.activity_date);
    activeDatesByUser.set(row.user_id, dates);
  }
  const usersWithPlanToday = new Set((todayBlocks.data ?? []).map((row) => row.user_id));
  const remindedUsers = new Set((alreadyReminded.data ?? []).map((row) => row.user_id));
  let friendCounts: Map<string, number>;
  try {
    friendCounts = await countUnreadFriendNotifications(supabase, `${today}T08:00:00+09:00`);
  } catch (friendError) {
    return NextResponse.json({ error: (friendError as Error).message }, { status: 500 });
  }
  const candidateUsers = new Set([...activeDatesByUser.keys(), ...usersWithPlanToday, ...friendCounts.keys()]);

  let remindersSent = 0;
  for (const userId of candidateUsers) {
    if (remindedUsers.has(userId)) continue;
    const activeDates = activeDatesByUser.get(userId) ?? new Set<string>();
    const { currentStreakDays } = calculateStreakDays(activeDates, today);
    // 오늘 이미 했으면 공부 리마인더는 안 보낸다. 스트릭도 오늘 계획도 없으면 보낼 이유가 없다.
    const studyReminder =
      !activeDates.has(today) && (currentStreakDays > 0 || usersWithPlanToday.has(userId));
    const friendCount = friendCounts.get(userId) ?? 0;
    if (!studyReminder && friendCount === 0) continue;

    const payload: DailyReminderPayload = {
      streakDays: currentStreakDays,
      ...(friendCount > 0 ? { friendCount } : {}),
      ...(studyReminder ? {} : { studyReminder: false }),
    };
    const { error: insertError } = await supabase
      .from("notifications")
      .insert({ user_id: userId, type: "daily_reminder", payload });
    if (!insertError) remindersSent += 1;
  }

  return NextResponse.json({ remindersSent, checkedUsers: candidateUsers.size });
}

export const GET = POST;
