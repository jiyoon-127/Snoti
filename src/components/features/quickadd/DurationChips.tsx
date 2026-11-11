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

// estimatedMinutes(분)를 칩 값으로 되돌린다 — 1/2/3시간에 정확히 맞으면 그 칩을 선택된 채로, 아니면
// "직접"을 고르고 그 분 값을 채워둔다. 값이 없으면 아무것도 선택하지 않는다.
export function minutesToDuration(minutes: number | null): { duration: DurationValue | null; customMinutes: string } {
  if (minutes == null) return { duration: null, customMinutes: "" };
  const matched = (Object.entries(DURATION_MINUTES) as [string, number][]).find(([, m]) => m === minutes);
  if (matched) return { duration: Number(matched[0]) as DurationValue, customMinutes: "" };
  return { duration: "custom", customMinutes: String(minutes) };
}

// 예상 시간 옆 "한 번에" 체크 — 기본은 나눠서(50분씩)이고, 체크하면 쪼개지 않고 한 덩어리로 잡는다.
export function OneSessionCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-sky-500"
      />
      한 번에
    </label>
  );
}

export function DurationChips({
  value,
  onChange,
  customMinutes,
  onCustomMinutesChange,
  heading = "✨ 한 가지만 더",
  oneSession,
}: {
  value: DurationValue | null;
  onChange: (next: DurationValue) => void;
  customMinutes: string;
  onCustomMinutesChange: (next: string) => void;
  heading?: string;
  // 공부처럼 나눠서 할 수 있는 일에만 넘긴다(약속은 한 덩어리라 안 넘김).
  oneSession?: { checked: boolean; onChange: (next: boolean) => void };
}) {
  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-500">{heading}</p>
      <div className="mt-1 flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">얼마나 걸릴까요?</p>
        {oneSession && <OneSessionCheckbox checked={oneSession.checked} onChange={oneSession.onChange} />}
      </div>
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
      {oneSession && (
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
          {oneSession.checked ? "쪼개지 않고 한 번에 잡아요" : "1시간 30분이 넘으면 50분씩 나눠서 잡아요"}
        </p>
      )}
    </div>
  );
}
