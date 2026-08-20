"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MonthCalendar, type CalendarDay } from "@/components/features/semester/MonthCalendar";
import { WeekGrid } from "@/components/features/schedule/WeekGrid";
import { DayAgenda } from "@/components/features/schedule/DayAgenda";
import { ConflictBanner } from "@/components/features/schedule/ConflictBanner";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { loadMonthDeadlines, CALENDAR_LEGEND } from "@/lib/supabase/calendarDeadlines";
import { buildCurrentWeekMonToFri, todayDateOnly } from "@/lib/scheduling/format";

// `/home/calendar` — 일별·주별·월별 캘린더 (일 뷰: ui_designs/17_conflict.png)
type ViewMode = "day" | "week" | "month";

const VIEW_OPTIONS: { key: ViewMode; label: string }[] = [
  { key: "day", label: "일" },
  { key: "week", label: "주" },
  { key: "month", label: "월" },
];

const REBALANCE_ROUTE = "/home/calendar/rebalance";
const weekDays = buildCurrentWeekMonToFri();

export default function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ resolved?: string }>;
}) {
  const router = useRouter();
  const { resolved } = use(searchParams);
  const [view, setView] = useState<ViewMode>("day");
  // TODO: 지금은 항상 고정 배너를 보여주고 resolved=1로만 숨긴다. 실제 충돌 감지 로직은 다음 라운드에서 교체 예정.
  const [showConflict, setShowConflict] = useState(resolved !== "1");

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
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900">캘린더</h1>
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
                    ? "flex-1 rounded-full bg-sky-100 py-2.5 text-sm font-bold text-sky-700"
                    : "flex-1 rounded-full border border-slate-200 py-2.5 text-sm font-semibold text-slate-500"
                }
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        {loadError && (
          <div className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-600">
            {loadError}
          </div>
        )}

        {view === "day" &&
          (dayItems === null ? (
            <p className="text-sm text-slate-400">불러오는 중...</p>
          ) : (
            <div className="flex flex-col gap-4">
              <DayAgenda items={dayItems} />
              {showConflict && (
                <ConflictBanner
                  newEventText="저녁 약속 18:00 — 20:00"
                  conflictText="자료구조 과제 (16:00 — 18:00)"
                  aiSuggestion="D-4까지 남은 빈 시간에 2회로 분할 가능"
                  onCancel={() => setShowConflict(false)}
                  onConfirm={() => router.push(REBALANCE_ROUTE)}
                />
              )}
            </div>
          ))}

        {view === "week" &&
          (weekBlocks === null ? (
            <p className="text-sm text-slate-400">불러오는 중...</p>
          ) : (
            <WeekGrid weekDays={weekDays} blocks={weekBlocks} onSelectBlock={handleSelectBlock} />
          ))}

        {view === "month" &&
          (monthWeeks === null ? (
            <p className="text-sm text-slate-400">불러오는 중...</p>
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
