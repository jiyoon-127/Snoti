import { AlertCircleIcon, SparkleIcon } from "@/components/ui/icons";

export function ConflictBanner({
  newEventText,
  conflictText,
  aiSuggestion,
  onCancel,
  onConfirm,
}: {
  newEventText: string;
  conflictText: string;
  aiSuggestion: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="rounded-2xl border-2 border-rose-300 dark:border-rose-500/40 bg-white dark:bg-slate-900 p-4 shadow-sm">
      <p className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-50">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-500 dark:text-rose-400">
          <AlertCircleIcon className="h-4 w-4" />
        </span>
        일정이 겹쳐요
      </p>
      <p className="mt-3 text-sm leading-6 text-slate-700 dark:text-slate-200">
        새 약속 <span className="font-bold text-violet-600 dark:text-violet-400">&quot;{newEventText}&quot;</span>이{" "}
        <span className="font-bold text-sky-600 dark:text-sky-400">{conflictText}</span>와 겹쳐요.
      </p>

      <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-sm text-slate-700 dark:text-slate-200">
        <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
        <span>
          <span className="font-semibold text-sky-600 dark:text-sky-400">빈 시간에 재배치 가능</span>
          <br />
          {aiSuggestion}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 py-3 text-sm font-bold text-slate-500 dark:text-slate-400"
        >
          취소
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="flex-1 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
        >
          재배치안 확인
        </button>
      </div>
    </div>
  );
}
