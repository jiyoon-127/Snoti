import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildIcsCalendar, type IcsEvent } from "@/lib/scheduling/ics";
import { todayDateOnly } from "@/lib/scheduling/format";

export const runtime = "nodejs";

// 과거 데이터까지 다 내보낼 필요는 없어서, 오늘 기준 -7일 ~ +90일만 내보낸다.
const RANGE_DAYS_BEFORE = 7;
const RANGE_DAYS_AFTER = 90;
// quick_tasks는 시작/종료 시각이 없고 마감 시각(due_at)만 있어서, 캘린더에 보이도록 짧은 이벤트로 만든다.
const QUICK_TASK_EVENT_MINUTES = 30;

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addMinutesIso(iso: string, minutes: number): string {
  const date = new Date(iso);
  date.setUTCMinutes(date.getUTCMinutes() + minutes);
  return date.toISOString();
}

export async function GET() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요." },
      { status: 401 }
    );
  }

  const today = todayDateOnly();
  const rangeStart = `${addDaysIso(today, -RANGE_DAYS_BEFORE)}T00:00:00+09:00`;
  const rangeEnd = `${addDaysIso(today, RANGE_DAYS_AFTER)}T23:59:59+09:00`;

  const { data: blocks, error: blocksError } = await supabase
    .from("schedule_blocks")
    .select("id, title, starts_at, ends_at")
    .or("external_category.is.null,external_category.neq.google,calendar_import_id.not.is.null")
    .eq("user_id", user.id)
    .gte("starts_at", rangeStart)
    .lte("starts_at", rangeEnd);

  if (blocksError) {
    return NextResponse.json({ error: blocksError.message }, { status: 500 });
  }

  const { data: quickTasks, error: quickTasksError } = await supabase
    .from("quick_tasks")
    .select("id, title, due_at")
    .eq("user_id", user.id)
    .not("due_at", "is", null)
    .gte("due_at", rangeStart)
    .lte("due_at", rangeEnd);

  if (quickTasksError) {
    return NextResponse.json({ error: quickTasksError.message }, { status: 500 });
  }

  const events: IcsEvent[] = [
    ...(blocks ?? []).map((block): IcsEvent => ({
      uid: `${block.id}@snoti.app`,
      dtstart: block.starts_at,
      dtend: block.ends_at,
      summary: block.title,
    })),
    ...(quickTasks ?? [])
      .filter((task): task is typeof task & { due_at: string } => task.due_at !== null)
      .map((task): IcsEvent => ({
        uid: `quick-${task.id}@snoti.app`,
        dtstart: task.due_at,
        dtend: addMinutesIso(task.due_at, QUICK_TASK_EVENT_MINUTES),
        summary: `${task.title} (마감)`,
      })),
  ];

  const ics = buildIcsCalendar(events);

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="snoti.ics"',
    },
  });
}
