import { SparkleIcon } from "@/components/ui/icons";

export function StudyLoadResultCard({
  dailyLabel,
  totalDays,
  dailyProgressPercent,
}: {
  dailyLabel: string;
  totalDays: number;
  dailyProgressPercent: number;
}) {
  return (
    <div className="rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-5">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
        <SparkleIcon className="h-4 w-4" />
        분산 학습 계산 결과
      </p>
      <p className="mt-3 text-lg text-slate-900 dark:text-slate-50">
        하루{" "}
        <span className="font-bold text-sky-600 dark:text-sky-400">
          {dailyLabel}씩 {totalDays}일
        </span>{" "}
        분산 학습 권장
      </p>

      <div className="mt-4 rounded-xl bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-500 dark:text-slate-400">일별 권장 학습</span>
          <span className="font-semibold text-slate-900 dark:text-slate-50">{dailyLabel}</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-2 rounded-full bg-sky-400"
            style={{ width: `${Math.min(100, dailyProgressPercent)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
