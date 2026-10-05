import { AlertCircleIcon } from "@/components/ui/icons";

// 캘린더로 가져온 일정이 이미 등록된 과제와 같은 걸 수도 있을 때 보여준다 (ConflictBanner와
// 비슷하지만, "시간이 겹친다"가 아니라 "같은 일이 두 번 등록됐을 수도 있다"는 의미라 색을 다르게 해서 구분한다).
export function DuplicateBanner({
  importedText,
  assignmentText,
  onConfirmDuplicate,
  onDismiss,
}: {
  importedText: string;
  assignmentText: string;
  onConfirmDuplicate: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="rounded-xl border-2 border-amber-300 dark:border-amber-500/40 bg-white dark:bg-slate-900 p-4 shadow-sm">
      <p className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-50">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-500 dark:text-amber-400">
          <AlertCircleIcon className="h-4 w-4" />
        </span>
        같은 과제일 수도 있어요
      </p>
      <p className="mt-3 text-sm leading-6 text-slate-700 dark:text-slate-200">
        가져온 일정 <span className="font-bold text-amber-600 dark:text-amber-400">&quot;{importedText}&quot;</span>가
        이미 등록된 과제 <span className="font-bold text-sky-600 dark:text-sky-400">&quot;{assignmentText}&quot;</span>와
        같은 걸 수도 있어요.
      </p>

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onDismiss}
          className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 py-3 text-sm font-bold text-slate-500 dark:text-slate-400"
        >
          아니에요, 둘 다 둘게요
        </button>
        <button
          type="button"
          onClick={onConfirmDuplicate}
          className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-bold text-white"
        >
          맞아요, 가져온 일정 지우기
        </button>
      </div>
    </div>
  );
}
