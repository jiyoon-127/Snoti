"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MonthCalendar } from "@/components/features/semester/MonthCalendar";
import { MAY_WEEKS, CALENDAR_LEGEND } from "@/components/features/semester/mockCalendar";
import { WeekGrid } from "@/components/features/schedule/WeekGrid";
import { TodaySchedule } from "@/components/features/home/TodaySchedule";
import type { ScheduleBlock } from "@/components/features/schedule/mockScheduleBlocks";

// `/home/calendar` — 일별·주별·월별 캘린더
type ViewMode = "day" | "week" | "month";

const VIEW_OPTIONS: { key: ViewMode; label: string }[] = [
  { key: "day", label: "일" },
  { key: "week", label: "주" },
  { key: "month", label: "월" },
];

export default function CalendarPage() {
  const router = useRouter();
  const [view, setView] = useState<ViewMode>("day");

  function handleSelectBlock(block: ScheduleBlock) {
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
        {view === "day" && <TodaySchedule />}
        {view === "week" && <WeekGrid onSelectBlock={handleSelectBlock} />}
        {view === "month" && (
          <MonthCalendar
            monthLabel="5월"
            legendHint="시험·과제·마감"
            weeks={MAY_WEEKS}
            legend={CALENDAR_LEGEND}
          />
        )}
      </div>
    </div>
  );
}
