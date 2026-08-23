export function SubjectHoursBar({
  label,
  hours,
  maxHours,
  colorClass,
  textColorClass,
}: {
  label: string;
  hours: number;
  maxHours: number;
  colorClass: string;
  textColorClass: string;
}) {
  const widthPercent = Math.max(4, Math.round((hours / maxHours) * 100));

  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-700 dark:text-slate-200">{label}</span>
        <span className={`font-bold ${textColorClass}`}>{hours}h</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-2 rounded-full ${colorClass}`}
          style={{ width: `${widthPercent}%` }}
        />
      </div>
    </div>
  );
}
