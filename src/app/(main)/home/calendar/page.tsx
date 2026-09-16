"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MonthCalendar, type CalendarDay } from "@/components/features/semester/MonthCalendar";
import { WeekGrid } from "@/components/features/schedule/WeekGrid";
import { DayAgenda } from "@/components/features/schedule/DayAgenda";
import { ConflictBanner } from "@/components/features/schedule/ConflictBanner";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { loadMonthDeadlines, CALENDAR_LEGEND } from "@/lib/supabase/calendarDeadlines";
import { buildCurrentWeekMonToFri, todayDateOnly, toTimeRangeLabel } from "@/lib/scheduling/format";

// `/home/calendar` — 일별·주별·월별 캘린더 (일 뷰: ui_designs/17_conflict.png)
type ViewMode = "day" | "week" | "month";

const VIEW_OPTIONS: { key: ViewMode; label: string }[] = [
  { key: "day", label: "일" },
  { key: "week", label: "주" },
  { key: "month", label: "월" },
];

const REBALANCE_ROUTE = "/home/calendar/rebalance";
const HOME_ROUTE = "/home";
const weekDays = buildCurrentWeekMonToFri();

// 오늘 일정 중 실제로 시간이 겹치는 쌍을 찾는다. study 블록만 옮길 수 있으니(수업/개인 일정은 고정),
// 겹치는 쌍 중 study 쪽이 있는 첫 번째 쌍만 처리한다 (3개 이상 겹치는 복잡한 경우는 이번 범위 밖).
function findConflict(
  blocks: UiScheduleBlock[]
): { studyBlock: UiScheduleBlock; otherBlock: UiScheduleBlock } | null {
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i];
      const b = blocks[j];
      const overlaps =
        new Date(a.startsAt).getTime() < new Date(b.endsAt).getTime() &&
        new Date(b.startsAt).getTime() < new Date(a.endsAt).getTime();
      if (!overlaps) continue;

      if (a.tone === "study") return { studyBlock: a, otherBlock: b };
      if (b.tone === "study") return { studyBlock: b, otherBlock: a };
    }
  }
  return null;
}

export default function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ resolved?: string }>;
}) {
  const router = useRouter();
  const { resolved } = use(searchParams);
  const [view, setView] = useState<ViewMode>("day");
  const [dismissedConflict, setDismissedConflict] = useState(resolved === "1");

  const [dayItems, setDayItems] = useState<UiScheduleBlock[] | null>(null);
  const [weekBlocks, setWeekBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [monthLabel, setMonthLabel] = useState("");
  const [monthWeeks, setMonthWeeks] = useState<CalendarDay[][] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();

        if (view === "day") {
          const today = todayDateOnly();
          const result = await loadScheduleBlocks(supabase, { from: today, to: today });
          if (!cancelled) setDayItems(result);
        } else if (view === "week") {
          const from = weekDays[0].dateIso;
          const to = weekDays[weekDays.length - 1].dateIso;
          const result = await loadScheduleBlocks(supabase, { from, to });
          if (!cancelled) setWeekBlocks(result);
        } else {
          const { label, weeks } = await loadMonthDeadlines(supabase);
          if (!cancelled) {
            setMonthLabel(label);
            setMonthWeeks(weeks);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "일정을 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [view]);

  function handleSelectBlock(block: UiScheduleBlock) {
    router.push(`/semester/schedule-preview/${block.id}`);
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-4 pt-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push(HOME_ROUTE)}
            aria-label="뒤로"
            className="text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">캘린더</h1>
        </div>
        <div className="mt-4 flex gap-2">
          {VIEW_OPTIONS.map((option) => {
            const selected = option.key === view;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => setView(option.key)}
                className={
                  selected
                    ? "flex-1 rounded-full bg-sky-100 dark:bg-sky-500/15 py-2.5 text-sm font-bold text-sky-700 dark:text-sky-300"
                    : "flex-1 rounded-full border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-500 dark:text-slate-400"
                }
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {view === "day" &&
          (dayItems === null ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <DayAgenda items={dayItems} />
              {(() => {
                const conflict = findConflict(dayItems);
                if (!conflict || dismissedConflict) return null;
                return (
                  <ConflictBanner
                    newEventText={`${conflict.otherBlock.title} ${toTimeRangeLabel(conflict.otherBlock.startsAt, conflict.otherBlock.endsAt)}`}
                    conflictText={`${conflict.studyBlock.title} (${toTimeRangeLabel(conflict.studyBlock.startsAt, conflict.studyBlock.endsAt)})`}
                    aiSuggestion="빈 시간에 다시 배치할 수 있어요"
                    onCancel={() => setDismissedConflict(true)}
                    onConfirm={() =>
                      router.push(`${REBALANCE_ROUTE}?blockId=${conflict.studyBlock.id}`)
                    }
                  />
                );
              })()}
            </div>
          ))}

        {view === "week" &&
          (weekBlocks === null ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <WeekGrid weekDays={weekDays} blocks={weekBlocks} onSelectBlock={handleSelectBlock} />
          ))}

        {view === "month" &&
          (monthWeeks === null ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <MonthCalendar
              monthLabel={monthLabel}
              legendHint="시험·과제·마감"
              weeks={monthWeeks}
              legend={CALENDAR_LEGEND}
            />
          ))}
      </div>
    </div>
  );
}
