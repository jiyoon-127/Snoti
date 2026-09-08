// StreakHeatmap(3단계: peak/active/rest)과 같은 구조를 4단계(학습 분량 기준)로 확장한 버전.
// 스트릭은 "했다/안 했다"만 보면 되지만, 여기는 "얼마나 했는지"가 중요해서 단계를 늘렸다.
export type FocusHeatmapLevel = "none" | "light" | "medium" | "heavy";

export type FocusHeatmapDay = { date: string; level: FocusHeatmapLevel };
export type FocusHeatmapWeek = { monthLabel?: string; days: FocusHeatmapDay[] };

const CELL_COLOR: Record<FocusHeatmapLevel, string> = {
  none: "bg-slate-100 dark:bg-slate-800",
  light: "bg-sky-200 dark:bg-sky-500/25",
  medium: "bg-sky-400 dark:bg-sky-500/60",
  heavy: "bg-sky-600 dark:bg-sky-400",
};

const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

export function FocusHeatmap({
  weeks,
  selectedDate,
  onSelectDate,
}: {
  weeks: FocusHeatmapWeek[];
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
}) {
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
              {week.days.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => onSelectDate(day.date)}
                  aria-label={day.date}
                  className={`h-5 rounded-md ${CELL_COLOR[day.level]} ${
                    selectedDate === day.date ? "ring-2 ring-sky-500 ring-offset-1" : ""
                  }`}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-4 border-t border-dashed border-slate-200 dark:border-slate-700 pt-3 text-xs text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${CELL_COLOR.heavy}`} />
          많이
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${CELL_COLOR.medium}`} />
          보통
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${CELL_COLOR.light}`} />
          조금
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${CELL_COLOR.none}`} />
          쉼
        </span>
      </div>
    </div>
  );
}
