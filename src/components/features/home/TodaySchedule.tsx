"use client";

import Link from "next/link";
import { CalendarIcon } from "@/components/ui/icons";
import { toDateLabel, toDateOnly, toMinutes, toTimeLabel, withCourseBracket, scheduleBlockDisplayTitle } from "@/lib/scheduling/format";
import { homeTimelineWindow, layoutHomeTimeline, homeScheduleState, nextHomeSchedule, TIMELINE_MINUTES } from "@/lib/scheduling/homeTimeline";
import { isImportedAllDayEvent } from "@/lib/scheduling/placeStudyBlocks";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";

const PIXELS_PER_MINUTE = 2.4;
const TIMELINE_HEIGHT = TIMELINE_MINUTES * PIXELS_PER_MINUTE;

const CATEGORY_LABELS: Record<UiScheduleBlock["tone"], string> = {
  class: "전공", study: "공부", personal: "개인 일정", routine: "정기 할 일",
};

function detailHref(item: UiScheduleBlock) {
  return `/home/calendar/block/${encodeURIComponent(item.id)}`;
}

// 공부 일정을 누르면 기존처럼 해당 blockId로 집중 모드를 연다. 상세/수정은 별도 링크로 제공한다.
function scheduleHref(item: UiScheduleBlock) {
  if (item.tone !== "study" || item.status !== "scheduled") return detailHref(item);
  const params = new URLSearchParams({
    blockId: item.id,
    title: withCourseBracket(item.courseName, item.title),
    minutes: String(toMinutes(item.startsAt, item.endsAt)),
  });
  return `/focus?${params.toString()}`;
}

function timeRange(item: UiScheduleBlock, includeDate = true) {
  const start = toTimeLabel(item.startsAt);
  const end = toTimeLabel(item.endsAt);
  return `${start}–${includeDate && toDateOnly(item.startsAt) !== toDateOnly(item.endsAt) ? `${toDateLabel(item.endsAt)} ` : ""}${end}`;
}

export function TodaySchedule({ items, now, rightAction }: {
  items: UiScheduleBlock[];
  now: number;
  rightAction?: React.ReactNode;
}) {
  const window = homeTimelineWindow(now);
  // 외부 캘린더의 하루 종일 일정(공휴일·행사 등)은 표시용일 수 있어서, 시간표 칸을 차지하거나 하루 내내
  // "진행 중"으로 세지 않고 위에 이름만 보여준다(배치·겹침 알림과 같은 기준, isImportedAllDayEvent).
  const allDayItems = items.filter((item) =>
    isImportedAllDayEvent({ starts_at: item.startsAt, ends_at: item.endsAt, calendar_import_id: item.calendarImportId ?? null })
  );
  const timedItems = items.filter((item) => !allDayItems.includes(item));
  const placements = layoutHomeTimeline(timedItems, now);
  const next = nextHomeSchedule(timedItems, now);
  const currentCount = placements.filter(({ item }) => homeScheduleState(item, now) === "진행 중").length;
  const currentDate = toDateOnly(new Date(now).toISOString());
  const cramped = placements.filter((entry) => entry.durationMinutes * PIXELS_PER_MINUTE < 96 || entry.columns > 2);

  return (
    <section aria-labelledby="today-schedule-title" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2 id="today-schedule-title" className="text-lg font-bold text-slate-900 dark:text-slate-50">오늘의 일정</h2>
        <div className="flex items-center gap-2">
          {rightAction}
          <Link href="/home/calendar" aria-label="캘린더 보기" className="inline-flex min-h-11 items-center gap-1 rounded-full bg-sky-50 px-3 text-xs font-bold text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
            <CalendarIcon className="h-4 w-4" />캘린더
          </Link>
        </div>
      </div>
      <div className="mt-1 mb-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className={currentCount ? "font-semibold text-sky-600 dark:text-sky-400" : "text-slate-500 dark:text-slate-400"}>
          {currentCount ? `지금 ${currentCount}개 일정 진행 중` : "지금은 진행 중인 일정이 없어요"}
        </span>
        {next && (
          <Link href={detailHref(next)} className="flex min-h-11 min-w-0 max-w-full items-center gap-1 text-slate-500 underline-offset-4 hover:underline dark:text-slate-400">
            <span className="shrink-0 font-semibold text-sky-600 dark:text-sky-400">다음 {toDateOnly(next.startsAt) !== currentDate ? `${toDateLabel(next.startsAt)} ` : ""}{toTimeLabel(next.startsAt)}</span>
            <span className="truncate">{scheduleBlockDisplayTitle(next)}</span>
          </Link>
        )}
      </div>
      {allDayItems.length > 0 && (
        <div className="-mt-2 mb-4 flex flex-wrap gap-2">
          {allDayItems.map((item) => (
            <Link key={item.id} href={detailHref(item)} className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full bg-slate-100 px-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <span className="shrink-0 font-semibold">하루 종일</span>
              <span className="truncate">{scheduleBlockDisplayTitle(item)}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="relative pt-3 pb-5" aria-label="현재 시간 기준 이전 1시간부터 이후 1시간까지의 일정">
        <div className="relative" style={{ height: TIMELINE_HEIGHT }} data-home-timeline>
          {/* 일정이 없어도 3개 시간 구간과 마지막 경계 눈금을 유지한다. */}
          {[0, 1, 2, 3].map((index) => {
            const tick = new Date(window.start + index * 3600000).toISOString();
            return (
              <div key={tick} className="pointer-events-none absolute inset-x-0" style={{ top: index * 60 * PIXELS_PER_MINUTE }} data-hour-tick={tick}>
                <div className="absolute left-0 -translate-y-1/2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {toDateOnly(tick) !== currentDate && <span className="block text-[10px]">{toDateLabel(tick)}</span>}
                  {toTimeLabel(tick)}
                </div>
                <div className="ml-14 border-t border-slate-200 dark:border-slate-800" />
              </div>
            );
          })}
          <div className="absolute inset-y-0 right-0 left-14">
            {placements.length === 0 && (
              <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-slate-500 dark:text-slate-400">이 3시간에는 등록된 일정이 없어요</p>
            )}
            {placements.map((entry) => {
              const { item } = entry;
              const title = scheduleBlockDisplayTitle(item);
              const state = homeScheduleState(item, now);
              const isCurrent = state === "진행 중";
              const isNext = item.id === next?.id;
              const isPast = state === "지난 일정" || state === "완료" || state === "미완료";
              const isCramped = cramped.includes(entry);
              const status = isNext ? "다음 일정" : state;
              const label = `${title}, ${timeRange(item)}, ${status}`;
              return (
                <div key={item.id} data-schedule-id={item.id}
                  className={`absolute overflow-hidden rounded-lg border-l-4 ${isCurrent ? "border-sky-500 bg-sky-100 dark:bg-sky-500/20" : isNext ? "border-sky-400 bg-sky-50 dark:bg-sky-500/10" : "border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-800"}`}
                  style={{ top: `${entry.startMinute / TIMELINE_MINUTES * 100}%`, height: `${(entry.durationMinutes || 1) / TIMELINE_MINUTES * 100}%`, left: `calc(${entry.column / entry.columns * 100}% + 2px)`, width: `calc(${100 / entry.columns}% - 4px)` }}>
                  <Link href={scheduleHref(item)} aria-label={label} title={label} className={`block h-full overflow-hidden px-2 py-1 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-500 ${!isCramped && item.tone === "study" && item.status === "scheduled" ? "pr-12" : ""} ${isPast ? "text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-50"}`}>
                    {isCramped ? <span className="block truncate text-xs font-semibold">{title}</span> : (
                      <>
                        <span className={`block truncate text-[11px] font-semibold ${isCurrent || isNext ? "text-sky-700 dark:text-sky-300" : "text-slate-500 dark:text-slate-400"}`}>{status} · {CATEGORY_LABELS[item.tone]}</span>
                        <span className="line-clamp-2 text-sm font-bold">{title}</span>
                        <span className="block truncate text-xs tabular-nums">{timeRange(item, false)}</span>
                        {(entry.continuesBefore || entry.continuesAfter) && <span className="block truncate text-[11px]">{entry.continuesBefore ? "이전 시간부터 · " : ""}{entry.continuesAfter ? "이후에도 계속" : ""}</span>}
                      </>
                    )}
                  </Link>
                  {!isCramped && item.tone === "study" && item.status === "scheduled" && <Link href={detailHref(item)} aria-label={`${title} 상세 보기 및 수정`} className="absolute top-0 right-0 flex min-h-11 min-w-11 items-center justify-center rounded-lg text-xs font-semibold text-sky-700 hover:underline focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-300">상세</Link>}
                </div>
              );
            })}
          </div>
          <div className="pointer-events-none absolute inset-x-0 z-10" style={{ top: (now - window.start) / 60000 * PIXELS_PER_MINUTE }} data-current-time={new Date(now).toISOString()}>
            <span className="absolute top-0 left-0 -translate-y-1/2 rounded bg-sky-500 px-1 py-0.5 text-[11px] font-bold tabular-nums text-white">{toTimeLabel(new Date(now).toISOString())}</span>
            <span className="absolute top-0 right-0 left-14 border-t-2 border-sky-500"><span className="absolute -top-1.5 -left-1 h-2.5 w-2.5 rounded-full bg-sky-500" /></span>
          </div>
        </div>
      </div>

      {/* 짧거나 많이 겹치는 일정은 시간 비율을 늘리지 않고, 아래에 충분한 터치 영역과 전체 정보를 제공한다. */}
      {cramped.length > 0 && (
        <div className="mt-2 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800" aria-label="짧거나 겹치는 일정 상세 목록">
          {cramped.map(({ item }) => (
            <div key={item.id} className="flex min-w-0 items-center gap-2">
              <Link href={scheduleHref(item)} className="min-h-11 min-w-0 flex-1 py-2 focus-visible:outline-2 focus-visible:outline-sky-500">
                <span className="block text-sm font-semibold break-words text-slate-900 dark:text-slate-50">{scheduleBlockDisplayTitle(item)}</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">{timeRange(item)} · {item.id === next?.id ? "다음 일정" : homeScheduleState(item, now)}</span>
              </Link>
              {item.tone === "study" && item.status === "scheduled" && <Link href={detailHref(item)} aria-label={`${scheduleBlockDisplayTitle(item)} 상세 보기 및 수정`} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-xs font-semibold text-sky-600 dark:text-sky-400">상세</Link>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
