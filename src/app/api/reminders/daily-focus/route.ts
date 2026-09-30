import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PreferredWindow } from "@/lib/scheduling/placeStudyBlocks";

export const runtime = "nodejs";

// Vercel Cron(또는 Supabase pg_cron)이 하루 여러 번(예: 매시 정각) 호출하는 전용 라우트.
// 사용자 세션이 없는 서버-서버 호출이라 service role 클라이언트가 필요하다.
const CRON_SECRET = process.env.CRON_SECRET;

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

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

function currentKstWeekdayAndMinutes(): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    weekday: WEEKDAY_INDEX[lookup.weekday],
    minutes: (Number(lookup.hour) % 24) * 60 + Number(lookup.minute),
  };
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

// 오늘 요일에 적용되는 선호 시간대들 중 가장 이른 시작 시각(분)을 찾는다. 해당 없으면 null.
function earliestStartMinutesForWeekday(windows: PreferredWindow[], weekday: number): number | null {
  const applicable = windows.filter((window) => window.weekday === null || window.weekday === weekday);
  if (applicable.length === 0) return null;
  return Math.min(...applicable.map((window) => timeToMinutes(window.startTime)));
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
  const { weekday, minutes: nowMinutes } = currentKstWeekdayAndMinutes();

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, preferred_study_windows")
    .not("preferred_study_windows", "is", null);

  if (profilesError) {
    return NextResponse.json({ error: profilesError.message }, { status: 500 });
  }

  let remindersSent = 0;

  for (const profile of profiles ?? []) {
    const windows = (profile.preferred_study_windows as unknown as PreferredWindow[] | null) ?? [];
    if (windows.length === 0) continue;

    const startMinutes = earliestStartMinutesForWeekday(windows, weekday);
    if (startMinutes === null || nowMinutes < startMinutes) continue;

    const [{ data: existingReminder }, { data: completedToday }] = await Promise.all([
      supabase
        .from("notifications")
        .select("id")
        .eq("user_id", profile.id)
        .eq("type", "daily_reminder")
        .gte("created_at", `${today}T00:00:00+09:00`)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("schedule_blocks")
        .select("id")
        .eq("user_id", profile.id)
        .eq("tone", "study")
        .eq("status", "completed")
        .gte("starts_at", `${today}T00:00:00+09:00`)
        .lt("starts_at", `${today}T23:59:59+09:00`)
        .limit(1)
        .maybeSingle(),
    ]);

    if (existingReminder || completedToday) continue;

    const { error: insertError } = await supabase
      .from("notifications")
      .insert({ user_id: profile.id, type: "daily_reminder" });

    if (!insertError) remindersSent += 1;
  }

  return NextResponse.json({ remindersSent, checkedUsers: profiles?.length ?? 0 });
}

export const GET = POST;
