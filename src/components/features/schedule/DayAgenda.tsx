type DayAgendaItem = {
  time: string;
  title: string;
  bgClass: string;
  timeTextClass: string;
  hasConflict?: boolean;
};

const ITEMS: DayAgendaItem[] = [
  { time: "14:00", title: "미적분 II", bgClass: "bg-amber-50", timeTextClass: "text-amber-500" },
  {
    time: "16:00",
    title: "자료구조 과제 · 2h",
    bgClass: "bg-sky-50",
    timeTextClass: "text-sky-500",
    hasConflict: true,
  },
];

export function DayAgenda() {
  return (
    <div className="flex flex-col gap-3">
      {ITEMS.map((item) => (
        <div
          key={item.time}
          className={`relative flex items-center gap-4 rounded-2xl ${item.bgClass} p-4`}
        >
          <span className={`w-14 shrink-0 text-sm font-semibold ${item.timeTextClass}`}>
            {item.time}
          </span>
          <span className="text-base text-slate-700">{item.title}</span>
          {item.hasConflict && (
            <span className="absolute right-3 top-3 h-2 w-2 rounded-full bg-rose-400" />
          )}
        </div>
      ))}
    </div>
  );
}
