import { CheckIcon } from "@/components/ui/icons";

type Day = { label: string; isToday?: boolean };

const DAYS: Day[] = [
  { label: "목" },
  { label: "금" },
  { label: "토" },
  { label: "일" },
  { label: "월" },
  { label: "화" },
  { label: "오늘", isToday: true },
];

export function WeekCheckRow() {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-400">최근 7일</p>
      <div className="mt-3 flex justify-between">
        {DAYS.map((day) => (
          <div key={day.label} className="flex flex-col items-center gap-1.5">
            <span
              className={
                day.isToday
                  ? "flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-emerald-400 ring-offset-2"
                  : "flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white"
              }
            >
              <CheckIcon className="h-4 w-4" />
            </span>
            <span
              className={
                day.isToday
                  ? "text-xs font-bold text-emerald-600"
                  : "text-xs text-slate-400"
              }
            >
              {day.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
