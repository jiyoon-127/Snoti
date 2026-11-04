export type DurationValue = 1 | 2 | 3 | "custom";

export const DURATION_OPTIONS: { value: DurationValue; label: string }[] = [
  { value: 1, label: "1시간" },
  { value: 2, label: "2시간" },
  { value: 3, label: "3시간" },
  { value: "custom", label: "직접" },
];

// ManualInputPanel(직접 입력 폼)와 이 파일의 follow-up 카드가 같은 분 단위 매핑을 쓴다.
export const DURATION_MINUTES: Record<Exclude<DurationValue, "custom">, number> = {
  1: 60,
  2: 120,
  3: 180,
};

const OPTIONS = DURATION_OPTIONS;

// 고른 칩과 직접 입력 칸의 값을 분으로 바꾼다. 아직 안 골랐거나 입력이 비어 있으면 null — 임의의 값으로
// 채우지 않고, 고를 때까지 다음 단계로 넘어가지 않게 한다.
export function durationToMinutes(duration: DurationValue | null, customMinutes: string): number | null {
  if (duration === null) return null;
  if (duration === "custom") {
    const parsed = Number(customMinutes);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
  }
  return DURATION_MINUTES[duration];
}

export function DurationChips({
  value,
  onChange,
  customMinutes,
  onCustomMinutesChange,
}: {
  value: DurationValue | null;
  onChange: (next: DurationValue) => void;
  customMinutes: string;
  onCustomMinutesChange: (next: string) => void;
}) {
  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-500">
        ✨ 한 가지만 더
      </p>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">얼마나 걸릴까요?</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {OPTIONS.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.label}
              type="button"
              onClick={() => onChange(option.value)}
              className={
                selected
                  ? "rounded-full border border-sky-400 bg-sky-50 dark:bg-sky-500/10 px-4 py-2 text-sm font-bold text-sky-600 dark:text-sky-400"
                  : "rounded-full border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-500 dark:text-slate-400"
              }
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {value === "custom" && (
        <input
          type="number"
          inputMode="numeric"
          min={1}
          value={customMinutes}
          onChange={(event) => onCustomMinutesChange(event.target.value)}
          placeholder="분 단위로 입력"
          aria-label="예상 소요 시간(분)"
          className="mt-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />
      )}
    </div>
  );
}
