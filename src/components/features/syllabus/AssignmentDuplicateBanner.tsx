import { AlertCircleIcon } from "@/components/ui/icons";

// 같은 과목 안에서 마감일이 같은 과제 두 개를 발견했을 때 보여준다(강의계획서로 들어온 과제 +
// "시험 대신 과제로 대체"로 수동 추가한 과제가 사실 같은 걸 가리키는 경우 등). 캘린더 가져오기의
// DuplicateBanner와 달리 어느 쪽이 "원본"인지 앱이 알 수 없어서, 둘 중 지울 쪽을 사용자가 직접 고른다.
export function AssignmentDuplicateBanner({
  titleA,
  titleB,
  onDeleteA,
  onDeleteB,
  onDismiss,
}: {
  titleA: string;
  titleB: string;
  onDeleteA: () => void;
  onDeleteB: () => void;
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
        마감일이 같은 <span className="font-bold text-amber-600 dark:text-amber-400">&quot;{titleA}&quot;</span>와{" "}
        <span className="font-bold text-sky-600 dark:text-sky-400">&quot;{titleB}&quot;</span>, 같은 과제인가요?
      </p>

      <button
        type="button"
        onClick={onDismiss}
        className="mt-3 w-full rounded-xl bg-slate-100 dark:bg-slate-800 py-3 text-sm font-bold text-slate-500 dark:text-slate-400"
      >
        아니에요, 둘 다 둘게요
      </button>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={onDeleteA}
          className="min-w-0 flex-1 truncate rounded-xl border border-amber-300 dark:border-amber-500/40 px-2 py-3 text-xs font-bold text-amber-600 dark:text-amber-400"
        >
          &quot;{titleA}&quot; 지우기
        </button>
        <button
          type="button"
          onClick={onDeleteB}
          className="min-w-0 flex-1 truncate rounded-xl border border-amber-300 dark:border-amber-500/40 px-2 py-3 text-xs font-bold text-amber-600 dark:text-amber-400"
        >
          &quot;{titleB}&quot; 지우기
        </button>
      </div>
    </div>
  );
}
