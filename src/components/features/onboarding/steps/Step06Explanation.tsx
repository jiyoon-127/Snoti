import { SparkleIcon } from "@/components/ui/icons";

const FACTORS: { color: string; label: string }[] = [
  { color: "bg-rose-400", label: "마감일" },
  { color: "bg-amber-400", label: "평가 비율" },
  { color: "bg-sky-400", label: "예상 소요" },
  { color: "bg-emerald-400", label: "빈 시간" },
  { color: "bg-violet-400", label: "분할 가능성" },
  { color: "bg-slate-500", label: "학습 패턴" },
];

export function Step06Explanation() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-3">
        <div className="flex w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl bg-sky-50 dark:bg-sky-500/10 px-2 py-4 text-center">
          <span className="text-xs font-bold text-sky-600 dark:text-sky-400">학습 블록</span>
          <span className="mt-2 h-px w-8 bg-sky-200 dark:bg-sky-500/20" />
          <span className="text-sm font-bold text-slate-900 dark:text-slate-50">복습</span>
          <span className="text-xs text-slate-400 dark:text-slate-500">40분</span>
        </div>
        <div className="flex-1 rounded-2xl border border-slate-100 dark:border-slate-800 p-4">
          <p className="flex items-center gap-1.5 text-sm font-bold text-sky-600 dark:text-sky-400">
            <SparkleIcon className="h-3.5 w-3.5" />
            배치 이유
          </p>
          <p className="mt-1.5 text-sm leading-6 text-slate-700 dark:text-slate-200">
            마감까지 시간이 짧고, 비어 있는 시간이라 우선 배치했어요
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
          마감일·평가비율·빈 시간을 같이 봐요
        </p>
        <div className="grid grid-cols-2 gap-3">
          {FACTORS.map((factor) => (
            <div
              key={factor.label}
              className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 px-4 py-3"
            >
              <span className={`h-2 w-2 rounded-full ${factor.color}`} />
              <span className="text-sm text-slate-700 dark:text-slate-200">{factor.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
