import { CheckIcon } from "@/components/ui/icons";

export type WeekCheckDay = { label: string; active: boolean; isToday: boolean };

export function WeekCheckRow({ days }: { days: WeekCheckDay[] }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-400">최근 7일</p>
      <div className="mt-3 flex justify-between">
        {days.map((day, index) => {
          const circleClass = day.active
            ? "flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white"
            : "flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-300";
          return (
            <div key={index} className="flex flex-col items-center gap-1.5">
              <span
                className={
                  day.isToday
                    ? `${circleClass} ring-2 ring-emerald-400 ring-offset-2`
                    : circleClass
                }
              >
                {day.active && <CheckIcon className="h-4 w-4" />}
              </span>
              <span
                className={
                  day.isToday
                    ? "text-xs font-bold text-emerald-600"
                    : "text-xs text-slate-400"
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
