export type HeatmapCellState = "peak" | "active" | "rest";

export type HeatmapWeek = {
  monthLabel?: string;
  days: HeatmapCellState[];
};

const CELL_COLOR: Record<HeatmapCellState, string> = {
  peak: "bg-emerald-600",
  active: "bg-emerald-400",
  rest: "bg-slate-100 dark:bg-slate-800",
};

const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

export function StreakHeatmap({ weeks }: { weeks: HeatmapWeek[] }) {
  return (
    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
      <div className="ml-8 grid grid-cols-7 gap-1.5 text-center text-xs text-slate-400 dark:text-slate-500">
        {WEEKDAY_LABELS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="mt-2 flex flex-col gap-1.5">
        {weeks.map((week, index) => (
          <div key={index} className="flex items-center gap-1.5">
            <span className="w-8 shrink-0 text-[11px] leading-tight text-slate-400 dark:text-slate-500">
              {week.monthLabel}
            </span>
            <div className="grid flex-1 grid-cols-7 gap-1.5">
              {week.days.map((day, dayIndex) => (
                <span
                  key={dayIndex}
                  className={`h-5 rounded-md ${CELL_COLOR[day]}`}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-4 border-t border-dashed border-slate-200 dark:border-slate-700 pt-3 text-xs text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${CELL_COLOR.peak}`} />
          최장 스트릭
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${CELL_COLOR.active}`} />
          활동
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${CELL_COLOR.rest}`} />
          쉼
        </span>
      </div>
    </div>
  );
}
