import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { IcsEvent } from "@/lib/scheduling/ics";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

// .ics 내보내기(export.ics)와 구글 캘린더 구독 주소(feed)가 함께 쓰는 "내보낼 일정 목록".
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

// includeImported가 false면 다른 캘린더(KLMS·구글 등)에서 가져온 일정은 뺀다 — 구독하는 쪽 캘린더에
// 이미 있는 일정이 두 번 보이지 않게.
export async function loadCalendarExportEvents(
  supabase: TypedClient,
  userId: string,
  options: { includeImported: boolean }
): Promise<IcsEvent[]> {
  const today = todayDateOnly();
  const rangeStart = `${addDaysIso(today, -RANGE_DAYS_BEFORE)}T00:00:00+09:00`;
  const rangeEnd = `${addDaysIso(today, RANGE_DAYS_AFTER)}T23:59:59+09:00`;

  let blocksQuery = supabase
    .from("schedule_blocks")
    .select("id, title, starts_at, ends_at")
    .eq("user_id", userId)
    .gte("starts_at", rangeStart)
    .lte("starts_at", rangeEnd);
  if (!options.includeImported) blocksQuery = blocksQuery.is("calendar_import_id", null);

  const [{ data: blocks, error: blocksError }, { data: quickTasks, error: quickTasksError }] = await Promise.all([
    blocksQuery,
    supabase
      .from("quick_tasks")
      .select("id, title, due_at")
      .eq("user_id", userId)
      .not("due_at", "is", null)
      .gte("due_at", rangeStart)
      .lte("due_at", rangeEnd),
  ]);
  if (blocksError) throw new Error(blocksError.message);
  if (quickTasksError) throw new Error(quickTasksError.message);

  return [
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
}
