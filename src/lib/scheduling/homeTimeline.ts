import { toDateOnly, toHourKst } from "@/lib/scheduling/format";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";

const HOUR_MS = 60 * 60 * 1000;
export const TIMELINE_MINUTES = 180;

export function homeTimelineWindow(now: number) {
  const iso = new Date(now).toISOString();
  const hour = toHourKst(iso).toString().padStart(2, "0");
  const currentHour = Date.parse(`${toDateOnly(iso)}T${hour}:00:00+09:00`);
  return { start: currentHour - HOUR_MS, end: currentHour + 2 * HOUR_MS };
}

// 홈에는 오늘 전체와 자정 양옆의 보이는 시간까지 필요하다. 전날 시작해 이어지는 일정도 조회한다.
export function homeScheduleRange(now: number) {
  const window = homeTimelineWindow(now);
  const midnight = Date.parse(`${toDateOnly(new Date(now).toISOString())}T00:00:00+09:00`);
  return {
    startsAt: new Date(Math.min(midnight, window.start)).toISOString(),
    endsAt: new Date(Math.max(midnight + 24 * HOUR_MS, window.end)).toISOString(),
  };
}

export type TimelinePlacement = {
  item: UiScheduleBlock;
  startMinute: number;
  durationMinutes: number;
  column: number;
  columns: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
};

export function layoutHomeTimeline(items: UiScheduleBlock[], now: number): TimelinePlacement[] {
  const window = homeTimelineWindow(now);
  const visible = items.flatMap((item) => {
    const start = Date.parse(item.startsAt);
    const end = Date.parse(item.endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return [];
    // 순간 일정(가져온 마감 등)도 해당 시각에 작은 표식으로 남긴다.
    if (start === end ? start < window.start || start >= window.end : end <= window.start || start >= window.end) return [];
    const clippedStart = Math.max(start, window.start);
    const clippedEnd = Math.min(end, window.end);
    return [{ item, start, end, clippedStart, clippedEnd }];
  }).sort((a, b) => a.start - b.start || a.end - b.end || a.item.id.localeCompare(b.item.id));

  const placements: TimelinePlacement[] = [];
  let group: TimelinePlacement[] = [];
  let columnEnds: number[] = [];
  let groupEnd = -Infinity;
  function finishGroup() {
    for (const placement of group) placement.columns = columnEnds.length;
    group = [];
    columnEnds = [];
  }

  for (const entry of visible) {
    if (entry.clippedStart >= groupEnd) finishGroup();
    const freeColumn = columnEnds.findIndex((end) => end <= entry.clippedStart);
    const column = freeColumn === -1 ? columnEnds.length : freeColumn;
    // 순간 일정도 같은 시각의 다른 일정과 구분한다. 실제 시간 데이터는 바꾸지 않는다.
    const occupiedUntil = Math.max(entry.clippedEnd, entry.clippedStart + 60000);
    columnEnds[column] = occupiedUntil;
    groupEnd = Math.max(...columnEnds);
    const placement: TimelinePlacement = {
      item: entry.item,
      startMinute: (entry.clippedStart - window.start) / 60000,
      durationMinutes: (entry.clippedEnd - entry.clippedStart) / 60000,
      column,
      columns: 1,
      continuesBefore: entry.start < window.start,
      continuesAfter: entry.end > window.end,
    };
    group.push(placement);
    placements.push(placement);
  }
  finishGroup();
  return placements;
}

export function homeScheduleState(item: UiScheduleBlock, now: number) {
  if (item.status === "completed") return "완료";
  if (item.status === "incomplete") return "미완료";
  if (Date.parse(item.endsAt) <= now) return "지난 일정";
  if (Date.parse(item.startsAt) <= now) return "진행 중";
  return "예정";
}

export function nextHomeSchedule(items: UiScheduleBlock[], now: number) {
  return items.filter((item) => item.status === "scheduled" && Date.parse(item.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || Date.parse(a.endsAt) - Date.parse(b.endsAt))[0] ?? null;
}
