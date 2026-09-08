import type { PreferredWindow } from "@/lib/scheduling/placeStudyBlocks";

// 1차 범위는 "요일 무관 공통 설정"만 지원 — 완전 커스텀 요일별 그리드는 다음 라운드.
export type PreferredBucketKey = "morning" | "afternoon" | "evening";

export const PREFERRED_BUCKETS: {
  key: PreferredBucketKey;
  label: string;
  startTime: string;
  endTime: string;
}[] = [
  { key: "morning", label: "아침", startTime: "06:00", endTime: "12:00" },
  { key: "afternoon", label: "오후", startTime: "12:00", endTime: "18:00" },
  { key: "evening", label: "저녁", startTime: "18:00", endTime: "24:00" },
];

export function bucketsToPreferredWindows(
  selectedBuckets: Set<PreferredBucketKey>
): PreferredWindow[] {
  return PREFERRED_BUCKETS.filter((bucket) => selectedBuckets.has(bucket.key)).map((bucket) => ({
    weekday: null,
    startTime: bucket.startTime,
    endTime: bucket.endTime,
  }));
}

export function preferredWindowsToBuckets(
  windows: PreferredWindow[]
): Set<PreferredBucketKey> {
  const selected = new Set<PreferredBucketKey>();
  for (const bucket of PREFERRED_BUCKETS) {
    if (windows.some((window) => window.startTime === bucket.startTime && window.endTime === bucket.endTime)) {
      selected.add(bucket.key);
    }
  }
  return selected;
}

export function PreferredWindowsField({
  selectedBuckets,
  onToggleBucket,
  dailyMaxMinutes,
  onDailyMaxMinutesChange,
}: {
  selectedBuckets: Set<PreferredBucketKey>;
  onToggleBucket: (key: PreferredBucketKey) => void;
  dailyMaxMinutes: string;
  onDailyMaxMinutesChange: (value: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-sm text-slate-400 dark:text-slate-500">선호 학습 시간대</p>
      <div className="mt-2 flex gap-2">
        {PREFERRED_BUCKETS.map((bucket) => (
          <button
            key={bucket.key}
            type="button"
            onClick={() => onToggleBucket(bucket.key)}
            className={
              selectedBuckets.has(bucket.key)
                ? "flex-1 rounded-xl bg-sky-500 py-2.5 text-sm font-bold text-white"
                : "flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-500 dark:text-slate-400"
            }
          >
            {bucket.label}
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm text-slate-400 dark:text-slate-500">하루 최대 학습 시간(분)</p>
      <input
        type="number"
        min={30}
        step={10}
        value={dailyMaxMinutes}
        onChange={(event) => onDailyMaxMinutesChange(event.target.value)}
        placeholder="예: 180"
        className="mt-2 w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-50"
      />
    </div>
  );
}
