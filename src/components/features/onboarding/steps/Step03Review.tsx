import { SparkleIcon, PencilIcon, CheckIcon } from "@/components/ui/icons";

const ROWS = [
  { label: "시험 일정", active: false },
  { label: "평가 비율", active: true },
  { label: "과제 마감일", active: false },
];

export function Step03Review() {
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-2xl border border-slate-100">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <SparkleIcon className="h-4 w-4 text-sky-400" />
          <span className="text-sm font-semibold text-slate-600">
            AI가 이렇게 이해했어요
          </span>
        </div>
        {ROWS.map((row) => (
          <div
            key={row.label}
            className={`flex items-center justify-between px-4 py-3.5 ${
              row.active ? "bg-sky-50" : "bg-white"
            }`}
          >
            <span>
              <span className="block text-base text-slate-900">
                {row.label}
              </span>
              {row.active && (
                <span className="block text-xs text-sky-500">수정 중</span>
              )}
            </span>
            <PencilIcon className="h-4 w-4 text-sky-500" />
          </div>
        ))}
      </div>

      <button
        type="button"
        className="flex items-center justify-center gap-2 rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
      >
        <CheckIcon className="h-5 w-5" />
        확정하기
      </button>
    </div>
  );
}
