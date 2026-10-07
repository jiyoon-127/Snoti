import { CheckIcon } from "@/components/ui/icons";

export type WeekCheckDay = { label: string; active: boolean; isToday: boolean };

export function WeekCheckRow({ days }: { days: WeekCheckDay[] }) {
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 p-4 shadow-sm">
      <p className="text-sm text-slate-400 dark:text-slate-500">최근 7일</p>
      <div className="mt-3 flex justify-between">
        {days.map((day, index) => {
          const circleClass = day.active
            ? "flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white"
            : "flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-300 dark:text-slate-600";
          return (
            <div key={index} className="flex flex-col items-center gap-1.5">
              <span
                className={
                  day.isToday
                    ? `${circleClass} ring-2 ring-emerald-400 ring-offset-2 ring-offset-white dark:ring-offset-slate-900`
                    : circleClass
                }
              >
                {day.active && <CheckIcon className="h-4 w-4" />}
              </span>
              <span
                className={
                  day.isToday
                    ? "text-xs font-bold text-emerald-600 dark:text-emerald-400"
                    : "text-xs text-slate-400 dark:text-slate-500"
                }
              >
                {day.isToday ? "오늘" : day.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
