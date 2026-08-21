import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { HeatmapCellState, HeatmapWeek } from "@/components/features/streak/StreakHeatmap";
import { todayDateOnly, weekdayIndexMonFirst } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

const LOOKBACK_DAYS = 60;

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export type StreakDay = { date: string; active: boolean; isToday: boolean };
export type StreakInfo = {
  currentStreakDays: number;
  last7Days: StreakDay[];
};

// 스트릭 계산 규칙 (오늘 자정이 아니라 "오늘 하루가 끝나기 전까지는 봐준다"는 유예 규칙):
// - 오늘 활동했으면: 오늘부터 거꾸로 며칠 연속인지 센다.
// - 오늘은 아직 안 했지만 어제 활동했으면: 어제부터 거꾸로 센다 (오늘이 지나기 전까진 스트릭이 안 끊긴 것으로 봄).
// - 어제도 안 했으면: 0.
//
// 예시로 검증: 활동일 = 5/10, 5/11, 5/13, 오늘 = 5/14
//  -> 오늘(5/14) 활동 안 함, 어제(5/13) 활동함 -> 5/13부터 거꾸로: 5/13(o), 5/12(x) -> 스트릭 1
//  (5/12에 한 번 끊겼기 때문에 5/10~5/11의 기록은 지금 스트릭에 포함되지 않음)
//
// DB 조회 없는 순수 함수로 분리해둬서, 내 스트릭과 친구 스트릭(friends.ts) 계산에 그대로 재사용한다.
export function calculateStreakDays(activeDates: Set<string>, today: string): StreakInfo {
  const yesterday = addDaysIso(today, -1);
  const streakAnchor = activeDates.has(today) ? today : activeDates.has(yesterday) ? yesterday : null;

  let currentStreakDays = 0;
  if (streakAnchor) {
    let cursor = streakAnchor;
    while (activeDates.has(cursor)) {
      currentStreakDays += 1;
      cursor = addDaysIso(cursor, -1);
    }
  }

  const last7Days: StreakDay[] = Array.from({ length: 7 }, (_, index) => {
    const date = addDaysIso(today, index - 6); // 6일 전 ~ 오늘
    return { date, active: activeDates.has(date), isToday: date === today };
  });

  return { currentStreakDays, last7Days };
}

export async function loadStreakInfo(supabase: TypedClient): Promise<StreakInfo> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const today = todayDateOnly();
  const rangeStart = addDaysIso(today, -LOOKBACK_DAYS);

  const { data, error } = await supabase
    .from("streak_activity")
    .select("activity_date")
    .eq("user_id", user.id)
    .gte("activity_date", rangeStart)
    .lte("activity_date", today);

  if (error) {
    throw new Error(error.message);
  }

  const activeDates = new Set((data ?? []).map((row) => row.activity_date));
  return calculateStreakDays(activeDates, today);
}

export type StreakRecordData = {
  weeks: HeatmapWeek[];
  maxStreakDays: number;
  totalActiveDays: number;
  breakCount: number;
};

// 학기 시작일이 속한 주의 월요일부터, 오늘(또는 학기 종료일 중 이른 날)까지 주 단위로 묶는다.
function buildHeatmapWeeks(
  startDate: string,
  endDate: string,
  activeDates: Set<string>,
  longestRun: { start: string; end: string } | undefined
): HeatmapWeek[] {
  const startWeekdayMonFirst = weekdayIndexMonFirst(`${startDate}T00:00:00+09:00`);
  let cursor = addDaysIso(startDate, -startWeekdayMonFirst);
  let lastMonth = "";
  const weeks: HeatmapWeek[] = [];

  while (cursor <= endDate) {
    const days: HeatmapCellState[] = [];
    let monthLabel: string | undefined;

    for (let i = 0; i < 7; i++) {
      const date = addDaysIso(cursor, i);
      const inLongestRun = Boolean(
        longestRun && date >= longestRun.start && date <= longestRun.end
      );
      days.push(inLongestRun ? "peak" : activeDates.has(date) ? "active" : "rest");

      if (i === 0) {
        const monthOfDate = date.slice(0, 7); // "YYYY-MM"
        if (monthOfDate !== lastMonth) {
          monthLabel = `${Number(date.slice(5, 7))}월`;
          lastMonth = monthOfDate;
        }
      }
    }

    weeks.push({ monthLabel, days });
    cursor = addDaysIso(cursor, 7);
  }

  return weeks;
}

// 스트릭 기록 화면(`/semester/streak-record`)용 — 학기 전체 활동을 히트맵 + 요약 통계로 만든다.
export async function loadStreakRecord(
  supabase: TypedClient,
  semester: { startDate: string; endDate: string }
): Promise<StreakRecordData> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data, error } = await supabase
    .from("streak_activity")
    .select("activity_date")
    .eq("user_id", user.id)
    .gte("activity_date", semester.startDate)
    .lte("activity_date", semester.endDate)
    .order("activity_date", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  const activeDates = new Set((data ?? []).map((row) => row.activity_date));
  const totalActiveDays = activeDates.size;

  // 활동일들을 연속 구간(run)으로 묶어서 최장 연속 기록과 "끊긴 횟수"를 구한다.
  const sortedDates = [...activeDates].sort();
  const runs: { start: string; end: string; length: number }[] = [];
  for (const date of sortedDates) {
    const previousRun = runs.at(-1);
    if (previousRun && addDaysIso(previousRun.end, 1) === date) {
      previousRun.end = date;
      previousRun.length += 1;
    } else {
      runs.push({ start: date, end: date, length: 1 });
    }
  }

  const maxStreakDays = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const breakCount = Math.max(runs.length - 1, 0);
  const longestRun = runs.find((run) => run.length === maxStreakDays);

  const today = todayDateOnly();
  const displayEnd = semester.endDate < today ? semester.endDate : today;

  return {
    weeks: buildHeatmapWeeks(semester.startDate, displayEnd, activeDates, longestRun),
    maxStreakDays,
    totalActiveDays,
    breakCount,
  };
}
