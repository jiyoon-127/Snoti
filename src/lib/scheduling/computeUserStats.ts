// 완료 기록 기반 개인화 보정 계수 계산 — DB 접근 없는 순수 함수 (placeStudyBlocks.ts와 같은 패턴).
// "실제소요시간/예상시간" 평균과 "완료가 가장 많이 몰린 요일/시간대"만 통계로 뽑아낸다 (머신러닝 아님).

export type CompletedBlockSample = {
  estimatedMinutes: number;
  actualMinutes: number;
  startsAt: string; // 완료율 요일/시간대 계산용 (오프셋 포함 timestamptz)
};

export type UserSchedulingStats = {
  durationCorrectionFactor: number;
  bestCompletionWeekday: number | null;
  bestCompletionHour: number | null;
  sampleSize: number;
};

const DEFAULT_DURATION_CORRECTION_FACTOR = 1.0;

// 요일은 시각과 무관하게 "그 날짜" 하나로 정해지므로, KST 날짜만 뽑아 UTC 자정에 앵커링해도 안전하다.
function kstWeekday(iso: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(`${lookup.year}-${lookup.month}-${lookup.day}T00:00:00Z`).getUTCDay();
}

function kstHour(iso: string): number {
  const hourText = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    hour12: false,
  }).format(new Date(iso));
  return Number(hourText) % 24; // 일부 환경에서 자정을 "24"로 표기하는 ICU 이슈 방지
}

// 가장 많이 등장한 키를 돌려준다 (동률이면 먼저 나온 쪽). 표본이 없으면 null.
function pickMostFrequentKey(counts: Map<number, number>): number | null {
  let bestKey: number | null = null;
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount) {
      bestKey = key;
      bestCount = count;
    }
  }
  return bestKey;
}

export function computeUserStats(samples: CompletedBlockSample[]): UserSchedulingStats {
  if (samples.length === 0) {
    return {
      durationCorrectionFactor: DEFAULT_DURATION_CORRECTION_FACTOR,
      bestCompletionWeekday: null,
      bestCompletionHour: null,
      sampleSize: 0,
    };
  }

  const ratios = samples
    .filter((sample) => sample.estimatedMinutes > 0)
    .map((sample) => sample.actualMinutes / sample.estimatedMinutes);
  const durationCorrectionFactor =
    ratios.length > 0
      ? ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length
      : DEFAULT_DURATION_CORRECTION_FACTOR;

  const weekdayCounts = new Map<number, number>();
  const hourCounts = new Map<number, number>();
  for (const sample of samples) {
    const weekday = kstWeekday(sample.startsAt);
    const hour = kstHour(sample.startsAt);
    weekdayCounts.set(weekday, (weekdayCounts.get(weekday) ?? 0) + 1);
    hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1);
  }

  return {
    durationCorrectionFactor,
    bestCompletionWeekday: pickMostFrequentKey(weekdayCounts),
    bestCompletionHour: pickMostFrequentKey(hourCounts),
    sampleSize: samples.length,
  };
}
