import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/serverSecrets";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TodaySummaryPayload } from "@/lib/notifications/messageFor";
import { countUnreadFriendNotifications } from "@/lib/notifications/friendDigest";
import { eveningReminderSendAt } from "@/lib/notifications/eveningReminder";

export const runtime = "nodejs";

// Vercel Cron이 매일 아침 한 번 호출해서, "오늘 과제 2개, 시험 1개, 수업 3개 있어요"처럼
// 당일 일정을 요약해 보내는 전용 라우트 — 홈 화면 위젯을 만들 수 없는 대신(PWA는 위젯 미지원)
// 아침에 오늘 할 일을 한눈에 보여주는 알림으로 비슷한 역할을 하게 한다.
// 마감 알림(기획안 9-f)은 알림 수를 늘리지 않으려고 따로 보내지 않고, 여기에 "⏰ ○○ 내일 마감"으로 합친다.
// 3일 안에 마감인데 공부 일정이 하나도 없는 과제도 "📌 공부 시간이 안 잡힌 과제 N개"로 같이 알려준다.
// 전날 저녁 리마인더(잠들기 30분 전) 이후 온 친구 알림도 따로 푸시하지 않고 "👋 친구 알림 N개"로 여기에 묶는다.
// KLMS 등에서 가져왔는데 아직 과제로 등록할지 답하지 않은 일정도 "📥 가져온 일정 N개"로 알려준다 —
// 등록해야 과제가 되고 위의 "내일 마감" 알림에도 잡히는데, 예전엔 자동 동기화로 들어온 건 아무도 묻지 않았다.
const UNPLANNED_LOOKAHEAD_DAYS = 3;
// 가져온 일정 후보는 앞으로 일주일 안에 있는 것만 센다(팀이 정한 값).
const IMPORT_OFFER_LOOKAHEAD_DAYS = 7;

function todayKstRange(): {
  todayIso: string;
  yesterdayIso: string;
  tomorrowIso: string;
  unplannedUntilIso: string;
  importOfferUntilIso: string;
  startIso: string;
  endIso: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const todayIso = `${lookup.year}-${lookup.month}-${lookup.day}`;
  const daysLater = (days: number) => {
    const date = new Date(`${todayIso}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  return {
    todayIso,
    yesterdayIso: daysLater(-1),
    tomorrowIso: daysLater(1),
    unplannedUntilIso: daysLater(UNPLANNED_LOOKAHEAD_DAYS),
    importOfferUntilIso: daysLater(IMPORT_OFFER_LOOKAHEAD_DAYS),
    startIso: `${todayIso}T00:00:00+09:00`,
    endIso: `${todayIso}T23:59:59+09:00`,
  };
}

export async function POST(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { todayIso, yesterdayIso, tomorrowIso, unplannedUntilIso, importOfferUntilIso, startIso, endIso } =
    todayKstRange();

  const [examCourses, dueAssignments, classBlocks, alreadyNotified, tomorrowAssignments, soonAssignments, importOffers] = await Promise.all([
    supabase.from("courses").select("user_id, midterm_date, final_date"),
    supabase
      .from("assignments")
      .select("due_date, is_completed, courses(user_id)")
      .eq("due_date", todayIso)
      .eq("is_completed", false),
    supabase
      .from("schedule_blocks")
      .select("user_id")
      .eq("tone", "class")
      .gte("starts_at", startIso)
      .lte("starts_at", endIso),
    supabase
      .from("notifications")
      .select("user_id")
      .eq("type", "today_summary")
      .gte("created_at", startIso),
    supabase
      .from("assignments")
      .select("title, courses(user_id, name)")
      .eq("due_date", tomorrowIso)
      .eq("is_completed", false),
    supabase
      .from("assignments")
      .select("id, courses(user_id)")
      .gte("due_date", todayIso)
      .lte("due_date", unplannedUntilIso)
      .eq("is_completed", false),
    // 설정 화면의 후보 목록(loadPendingImportAssignmentOffers)과 같은 기준.
    supabase
      .from("schedule_blocks")
      .select("user_id")
      .not("calendar_import_id", "is", null)
      .not("course_id", "is", null)
      .is("assignment_id", null)
      .is("possible_duplicate_of_assignment_id", null)
      .is("assignment_offer_dismissed_at", null)
      .gte("ends_at", new Date().toISOString())
      .lte("ends_at", `${importOfferUntilIso}T23:59:59+09:00`),
  ]);

  for (const result of [examCourses, dueAssignments, classBlocks, alreadyNotified, tomorrowAssignments, soonAssignments, importOffers]) {
    if (result.error) {
      return NextResponse.json({ error: result.error.message }, { status: 500 });
    }
  }

  const counts = new Map<string, TodaySummaryPayload>();
  const summaryFor = (userId: string) => {
    const current = counts.get(userId) ?? { assignmentCount: 0, examCount: 0, classCount: 0 };
    counts.set(userId, current);
    return current;
  };
  const bump = (userId: string, key: "assignmentCount" | "examCount" | "classCount") => {
    summaryFor(userId)[key] += 1;
  };

  for (const course of examCourses.data ?? []) {
    if (course.midterm_date === todayIso) bump(course.user_id, "examCount");
    if (course.final_date === todayIso) bump(course.user_id, "examCount");
  }
  for (const assignment of dueAssignments.data ?? []) {
    const userId = (assignment.courses as { user_id: string } | null)?.user_id;
    if (userId) bump(userId, "assignmentCount");
  }
  for (const block of classBlocks.data ?? []) {
    bump(block.user_id, "classCount");
  }
  for (const assignment of tomorrowAssignments.data ?? []) {
    const course = assignment.courses as { user_id: string; name: string } | null;
    if (!course) continue;
    const summary = summaryFor(course.user_id);
    summary.tomorrowDue = [...(summary.tomorrowDue ?? []), `${course.name} ${assignment.title}`];
  }

  for (const block of importOffers.data ?? []) {
    const summary = summaryFor(block.user_id);
    summary.importOfferCount = (summary.importOfferCount ?? 0) + 1;
  }

  // 곧 마감인 과제 중 공부 일정이 하나도 연결 안 된 것.
  const soonIds = (soonAssignments.data ?? []).map((assignment) => assignment.id);
  if (soonIds.length > 0) {
    const { data: plannedRows, error: plannedError } = await supabase
      .from("schedule_blocks")
      .select("assignment_id")
      .eq("tone", "study")
      .in("assignment_id", soonIds);
    if (plannedError) {
      return NextResponse.json({ error: plannedError.message }, { status: 500 });
    }
    const plannedIds = new Set((plannedRows ?? []).map((row) => row.assignment_id));
    for (const assignment of soonAssignments.data ?? []) {
      const userId = (assignment.courses as { user_id: string } | null)?.user_id;
      if (!userId || plannedIds.has(assignment.id)) continue;
      const summary = summaryFor(userId);
      summary.unplannedCount = (summary.unplannedCount ?? 0) + 1;
    }
  }

  // 전날 저녁 리마인더 이후 온 친구 알림 — 리마인더 시각이 사람마다 달라서(잠들기 30분 전) 각자의 수면
  // 시간으로 기준을 정한다. 자정 넘어 자는 사람은 기준이 오늘 새벽이 된다.
  try {
    const { data: sleepRows, error: sleepError } = await supabase.from("profiles").select("id, bedtime");
    if (sleepError) throw new Error(sleepError.message);
    const bedtimeByUser = new Map((sleepRows ?? []).map((row) => [row.id, row.bedtime]));
    const friendCounts = await countUnreadFriendNotifications(
      supabase,
      `${yesterdayIso}T00:00:00+09:00`,
      (userId) => eveningReminderSendAt(yesterdayIso, bedtimeByUser.get(userId) ?? null)
    );
    for (const [userId, friendCount] of friendCounts) {
      summaryFor(userId).friendCount = friendCount;
    }
  } catch (friendError) {
    return NextResponse.json({ error: (friendError as Error).message }, { status: 500 });
  }

  const alreadyNotifiedIds = new Set((alreadyNotified.data ?? []).map((row) => row.user_id));

  let sentCount = 0;
  for (const [userId, payload] of counts) {
    if (alreadyNotifiedIds.has(userId)) continue;
    const { error: insertError } = await supabase
      .from("notifications")
      .insert({ user_id: userId, type: "today_summary", payload });
    if (!insertError) sentCount += 1;
  }

  return NextResponse.json({ sentCount, usersWithTodayItems: counts.size });
}

export const GET = POST;
