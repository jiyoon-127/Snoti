export type CalendarDay = {
  date: number;
  dotColorClass?: string;
  isToday?: boolean;
} | null;

export function MonthCalendar({
  monthLabel,
  legendHint,
  weeks,
  legend,
}: {
  monthLabel: string;
  legendHint?: string;
  weeks: CalendarDay[][];
  legend?: { colorClass: string; label: string }[];
}) {
  const weekdayLabels = ["일", "월", "화", "수", "목", "금", "토"];

  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-lg font-bold text-slate-900 dark:text-slate-50">{monthLabel}</p>
        {legendHint && <p className="text-xs text-slate-400 dark:text-slate-500">{legendHint}</p>}
      </div>

      <div className="mt-3 grid grid-cols-7 text-center text-sm">
        {weekdayLabels.map((label, index) => (
          <span
            key={label}
            className={
              index === 0
                ? "py-1 text-rose-400"
                : index === 6
                  ? "py-1 text-sky-500 dark:text-sky-400"
                  : "py-1 text-slate-400 dark:text-slate-500"
            }
          >
            {label}
          </span>
        ))}
      </div>

      <div className="flex flex-col">
        {weeks.map((week, weekIndex) => (
          <div key={weekIndex} className="grid grid-cols-7 text-center">
            {week.map((day, dayIndex) => (
              <div key={dayIndex} className="flex flex-col items-center gap-0.5 py-2">
                {day && (
                  <>
                    {day.isToday ? (
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-500 text-sm font-bold text-white">
                        {day.date}
                      </span>
                    ) : (
                      <span
                        className={
                          dayIndex === 0
                            ? "text-sm text-rose-400"
                            : dayIndex === 6
                              ? "text-sm text-sky-500 dark:text-sky-400"
                              : "text-sm text-slate-900 dark:text-slate-50"
                        }
                      >
                        {day.date}
                      </span>
                    )}
                    <span
                      className={
                        day.dotColorClass
                          ? `h-1.5 w-1.5 rounded-full ${day.dotColorClass}`
                          : "h-1.5 w-1.5"
                      }
                    />
                  </>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>

      {legend && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-dashed border-slate-100 dark:border-slate-800 pt-3">
          {legend.map((item) => (
            <span
              key={item.label}
              className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
            >
              <span className={`h-2 w-2 rounded-full ${item.colorClass}`} />
              {item.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
