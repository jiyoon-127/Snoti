import { CheckIcon } from "@/components/ui/icons";

export type ExamStageStatus = "done" | "active" | "upcoming";

export type ExamStage = {
  order: number;
  title: string;
  dateRangeLabel: string;
  hoursLabel: string;
  status: ExamStageStatus;
  todayFocus?: string;
};

export function ExamStageCard({ stage }: { stage: ExamStage }) {
  const isActive = stage.status === "active";
  const isDone = stage.status === "done";

  return (
    <div
      className={
        isActive
          ? "rounded-2xl border border-sky-400 bg-sky-50 p-4"
          : "rounded-2xl border border-slate-100 bg-white p-4"
      }
    >
      <div className="flex items-center gap-3">
        <span
          className={
            isDone
              ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white"
              : isActive
                ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-base font-bold text-white"
                : "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-base font-bold text-slate-400"
          }
        >
          {isDone ? <CheckIcon className="h-4 w-4" /> : stage.order}
        </span>
        <div className="flex-1">
          <p className="flex items-center gap-2 text-base font-bold text-slate-900">
            {stage.title}
            {isActive && (
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-600">
                진행 중
              </span>
            )}
          </p>
          <p className="text-sm text-slate-400">
            {stage.dateRangeLabel} · {stage.hoursLabel}
          </p>
        </div>
      </div>

      {stage.todayFocus && (
        <div className="mt-3 rounded-xl bg-white p-3">
          <p className="text-xs text-slate-400">오늘 진행</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900">
            {stage.todayFocus}
          </p>
        </div>
      )}
    </div>
  );
}
