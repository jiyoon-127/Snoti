import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/serverSecrets";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  effectiveFocusStartDailyLimit,
  evaluateFocusStartAlert,
  pickFocusStartBlocks,
  shouldAutoDisableFocusStart,
  FOCUS_START_DEFAULT_DAILY_LIMIT,
  FOCUS_START_GRACE_MINUTES,
  FOCUS_START_IGNORE_LIMIT,
  FOCUS_START_LOOKAHEAD_MINUTES,
  type FocusStartOutcome,
} from "@/lib/notifications/focusStart";
import type { FocusStartPayload } from "@/lib/notifications/messageFor";
import type { Json } from "@/lib/supabase/types";
import { withCourseBracket } from "@/lib/scheduling/format";
import { sendEveningReminders } from "@/lib/notifications/sendEveningReminders";
import { sendStatusCards } from "@/lib/notifications/sendStatusCards";
import { isGoogleCalendarConfigured } from "@/lib/googleCalendar/google";
import { syncAllGoogleCalendars } from "@/lib/googleCalendar/exportSync";

export const runtime = "nodejs";

// 집중 시작 알림 — Supabase pg_cron이 5분마다 호출한다 (Vercel 무료 플랜 크론은 하루 1번만 돼서
// 이 용도로는 못 쓴다). 설정 방법은 docs/pilot-launch-checklist.md.
// 한 번 돌 때마다: ① 지난 알림에 반응했는지 판단 ② 5번 연속 무시한 사람은 알림 끄기
// ③ 곧 시작하는 공부 중 알림 보낼 것을 골라 notifications에 넣기(→ 웹훅이 푸시 발송).
//    하루 개수는 사용자가 고른 값에서 연속 무시 횟수만큼 줄인 값이다(effectiveFocusStartDailyLimit).
// ④ 잠들기 30분 전인 사람에게 저녁 리마인더 보내기(sendEveningReminders) — 사람마다 시각이 달라서 여기서 함께 돈다.
// ⑤ 안드로이드 "알림창에 오늘 일정" — 내용이 바뀐 기기에만 다시 보낸다(sendStatusCards).
// ⑥ 구글 캘린더로 바로 보내기(0053) — 연결한 사람의 바뀐 일정만 구글에 반영한다(syncAllGoogleCalendars).
const MINUTE_MS = 60 * 1000;

function kstDayRange(iso: string): { startIso: string; endIso: string } {
  const date = new Date(Date.parse(iso) + 9 * 60 * MINUTE_MS).toISOString().slice(0, 10);
  return { startIso: `${date}T00:00:00+09:00`, endIso: `${date}T23:59:59+09:00` };
}

function minutesBetween(startsAt: string, endsAt: string): number {
  return Math.max(Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / MINUTE_MS), 1);
}

export async function POST(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const now = new Date().toISOString();

  // ① 시작 후 30분이 지난 알림들을 판단한다.
  const evaluateBefore = new Date(Date.parse(now) - FOCUS_START_GRACE_MINUTES * MINUTE_MS).toISOString();
  const { data: pendingAlerts, error: pendingError } = await supabase
    .from("focus_start_alerts")
    .select("id, user_id, block_id, block_starts_at, acted_at, schedule_blocks(starts_at, status)")
    .eq("outcome", "pending")
    .lt("block_starts_at", evaluateBefore)
    .limit(500);
  if (pendingError) return NextResponse.json({ error: pendingError.message }, { status: 500 });

  const usersWithNewIgnore = new Set<string>();
  for (const alert of pendingAlerts ?? []) {
    const block = alert.schedule_blocks as unknown as { starts_at: string; status: string } | null;
    const outcome = evaluateFocusStartAlert({
      now,
      blockStartsAtWhenSent: alert.block_starts_at,
      currentBlock: block ? { startsAt: block.starts_at, status: block.status } : null,
      actedAt: alert.acted_at,
    });
    if (outcome === "pending") continue;
    await supabase.from("focus_start_alerts").update({ outcome, evaluated_at: now }).eq("id", alert.id);
    if (outcome === "ignored") usersWithNewIgnore.add(alert.user_id);
  }

  // ② 이번에 무시가 생긴 사람만, 최근 5번이 모두 무시인지 본다 (다시 켠 뒤에 보낸 알림만 센다).
  let autoDisabled = 0;
  for (const userId of usersWithNewIgnore) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("notify_focus_start, focus_start_enabled_at")
      .eq("id", userId)
      .maybeSingle();
    if (!profile?.notify_focus_start) continue;

    const { data: recent } = await supabase
      .from("focus_start_alerts")
      .select("outcome")
      .eq("user_id", userId)
      .in("outcome", ["acted", "ignored"])
      .gte("sent_at", profile.focus_start_enabled_at)
      .order("sent_at", { ascending: false })
      .limit(FOCUS_START_IGNORE_LIMIT);
    const outcomes = (recent ?? []).map((row) => row.outcome as FocusStartOutcome);
    if (shouldAutoDisableFocusStart(outcomes)) {
      await supabase
        .from("profiles")
        .update({ notify_focus_start: false, focus_start_auto_off_at: now })
        .eq("id", userId);
      autoDisabled += 1;
    }
  }

  // ③ 앞으로 10분 안에 시작하는 공부가 있는 사람만 살펴본다.
  const lookaheadEnd = new Date(Date.parse(now) + FOCUS_START_LOOKAHEAD_MINUTES * MINUTE_MS).toISOString();
  const { data: upcoming, error: upcomingError } = await supabase
    .from("schedule_blocks")
    .select("user_id")
    .eq("tone", "study")
    .eq("status", "scheduled")
    .gt("starts_at", now)
    .lte("starts_at", lookaheadEnd);
  if (upcomingError) return NextResponse.json({ error: upcomingError.message }, { status: 500 });

  const candidateUserIds = [...new Set((upcoming ?? []).map((row) => row.user_id))];
  const { startIso: todayStart } = kstDayRange(now);
  let sent = 0;

  for (const userId of candidateUserIds) {
    const [{ data: profile }, { count: subscriptionCount }] = await Promise.all([
      supabase
        .from("profiles")
        // "*"로 읽는다 — 0042 마이그레이션 전이라 focus_start_daily_limit 칸이 없어도 에러 없이 기본값을 쓰게.
        .select("*")
        .eq("id", userId)
        .maybeSingle(),
      supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", userId),
    ]);
    // 푸시를 켠 기기가 없으면 보내도 못 받는다 — 받지도 않은 알림을 "무시"로 세지 않게 아예 안 만든다.
    if (!profile?.notify_focus_start || !subscriptionCount) continue;

    const { startIso, endIso } = kstDayRange(lookaheadEnd);
    const [{ data: dayBlocks }, { count: alertsSentToday }, { data: recentDecided }] = await Promise.all([
      supabase
        .from("schedule_blocks")
        .select("id, title, starts_at, ends_at, status, courses(name)")
        .eq("user_id", userId)
        .eq("tone", "study")
        .gte("starts_at", startIso)
        .lte("starts_at", endIso),
      supabase
        .from("focus_start_alerts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("sent_at", todayStart),
      // 연속 무시 횟수를 세려고 최근 판단된 알림을 가져온다(다시 켠 뒤 것만).
      supabase
        .from("focus_start_alerts")
        .select("outcome")
        .eq("user_id", userId)
        .in("outcome", ["acted", "ignored"])
        .gte("sent_at", profile.focus_start_enabled_at)
        .order("sent_at", { ascending: false })
        .limit(FOCUS_START_IGNORE_LIMIT),
    ]);
    const blocks = dayBlocks ?? [];
    if (blocks.length === 0) continue;
    const { data: existingAlerts } = await supabase
      .from("focus_start_alerts")
      .select("block_id")
      .in("block_id", blocks.map((block) => block.id));

    const picked = pickFocusStartBlocks({
      now,
      studyBlocks: blocks.map((block) => ({
        id: block.id,
        startsAt: block.starts_at,
        endsAt: block.ends_at,
        status: block.status,
      })),
      alreadyAlertedBlockIds: new Set((existingAlerts ?? []).map((row) => row.block_id)),
      alertsSentToday: alertsSentToday ?? 0,
      dailyLimit: effectiveFocusStartDailyLimit(
        profile.focus_start_daily_limit ?? FOCUS_START_DEFAULT_DAILY_LIMIT,
        (recentDecided ?? []).map((row) => row.outcome as FocusStartOutcome)
      ),
      sleep: { bedtime: profile.bedtime, wakeTime: profile.wake_time },
    });

    for (const pick of picked) {
      const block = blocks.find((candidate) => candidate.id === pick.id)!;
      const courseName = (block.courses as { name: string } | null)?.name;
      // 같은 공부에 두 번 보내지 않게, 기록을 먼저 남기고(block_id+시작 시각 unique) 성공했을 때만 보낸다.
      const { data: alert, error: alertError } = await supabase
        .from("focus_start_alerts")
        .insert({ user_id: userId, block_id: block.id, block_starts_at: block.starts_at })
        .select("id")
        .single();
      if (alertError || !alert) continue;

      const payload: FocusStartPayload = {
        alertId: alert.id,
        blockId: block.id,
        title: withCourseBracket(courseName, block.title),
        startsAt: block.starts_at,
        minutes: minutesBetween(block.starts_at, block.ends_at),
      };
      const { error: notifyError } = await supabase
        .from("notifications")
        .insert({ user_id: userId, type: "focus_start", payload: payload as unknown as Json });
      if (!notifyError) sent += 1;
    }
  }

  // ④ 저녁 리마인더 — 여기서 실패해도 위의 집중 시작 알림은 이미 처리됐으니 결과에 오류만 적는다.
  let evening: { remindersSent: number; checkedUsers: number } | { error: string };
  try {
    evening = await sendEveningReminders(supabase, now);
  } catch (eveningError) {
    evening = { error: (eveningError as Error).message };
  }

  // ⑤ 상태 알림 — 마찬가지로 실패해도 위 결과는 그대로 둔다.
  let statusCards: { sent: number } | { error: string };
  try {
    statusCards = await sendStatusCards(supabase, now);
  } catch (statusError) {
    statusCards = { error: (statusError as Error).message };
  }

  // ⑥ 구글 캘린더 — 25초 안에 못 한 건 다음 차례(5분 뒤)에 이어서 한다.
  let googleCalendar: { users: number; applied: number; failed: number } | { error: string } | null = null;
  if (isGoogleCalendarConfigured()) {
    try {
      googleCalendar = await syncAllGoogleCalendars(supabase, { budgetMs: 25_000 });
    } catch (googleError) {
      googleCalendar = { error: (googleError as Error).message };
    }
  }

  return NextResponse.json({
    evening,
    statusCards,
    googleCalendar,
    evaluated: pendingAlerts?.length ?? 0,
    autoDisabled,
    candidates: candidateUserIds.length,
    sent,
  });
}

export const GET = POST;
