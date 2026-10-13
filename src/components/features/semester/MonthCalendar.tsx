import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";

export type CalendarDay = {
  date: number;
  // 같은 날에 시험/과제가 여러 개 겹치면 점도 그만큼 나란히 찍는다 — 하나만 찍으면 "오늘 1개"인지
  // "2개 이상"인지 구분이 안 된다는 피드백으로 바꿨다. 칸이 좁아서 너무 많으면 겹쳐 보이니
  // MAX_VISIBLE_DOTS로 자른다.
  dotColorClasses?: string[];
  isToday?: boolean;
} | null;

const MAX_VISIBLE_DOTS = 4;

export function MonthCalendar({
  monthLabel,
  weeks,
  legend,
  onPrevMonth,
  onNextMonth,
  canGoPrev = true,
  canGoNext = true,
}: {
  monthLabel: string;
  weeks: CalendarDay[][];
  legend?: { colorClass: string; label: string }[];
  // 둘 다 안 넘기면(예: 홈 캘린더의 월간 보기) 기존처럼 화살표 없이 달 이름만 보여준다.
  onPrevMonth?: () => void;
  onNextMonth?: () => void;
  canGoPrev?: boolean;
  canGoNext?: boolean;
}) {
  const weekdayLabels = ["일", "월", "화", "수", "목", "금", "토"];
  const hasNavigation = Boolean(onPrevMonth || onNextMonth);

  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm">
      <div className="flex items-center justify-between">
        {hasNavigation ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrevMonth}
              disabled={!canGoPrev}
              aria-label="이전 달"
              className="p-1 text-slate-400 dark:text-slate-500 disabled:opacity-30"
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
            <p className="w-14 text-center text-base font-bold text-slate-900 dark:text-slate-50">
              {monthLabel}
            </p>
            <button
              type="button"
              onClick={onNextMonth}
              disabled={!canGoNext}
              aria-label="다음 달"
              className="p-1 text-slate-400 dark:text-slate-500 disabled:opacity-30"
            >
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <p className="text-base font-bold text-slate-900 dark:text-slate-50">{monthLabel}</p>
        )}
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
                    <span className="flex h-1.5 items-center gap-0.5">
                      {day.dotColorClasses?.slice(0, MAX_VISIBLE_DOTS).map((colorClass, dotIndex) => (
                        <span key={dotIndex} className={`h-1.5 w-1.5 rounded-full ${colorClass}`} />
                      ))}
                    </span>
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
