import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { loadStreakRecord, loadStreakInfo } from "@/lib/supabase/streak";
import { loadPreviousSemester } from "@/lib/supabase/semesters";
import { todayDateOnly, toHourKst, toDateOnly, weekdayIndexMonFirst } from "@/lib/scheduling/format";
import type { FocusHeatmapDay, FocusHeatmapLevel, FocusHeatmapWeek } from "@/components/features/report/FocusHeatmap";

type TypedClient = SupabaseClient<Database>;

// 개인화 보정 계수(스펙 #12)와 같은 기준 — 완료 기록이 이 정도는 쌓여야 신뢰할 만하다고 본다.
const MIN_SAMPLE_SIZE_FOR_CORRECTION = 5;

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((to - from) / (24 * 60 * 60 * 1000));
}

type StudyBlockRow = {
  starts_at: string;
  actual_minutes: number | null;
  status: "scheduled" | "completed" | "incomplete";
  courses: { name: string } | null;
};

// 학기 기간(KST 날짜) 안에서 시작된 study 블록을 전부 가져온다 — 완료/미완료/진행예정 다 포함해서
// 호출하는 쪽에서 필요에 맞게(완료율은 완료+미완료, 학습시간은 actual_minutes 있는 것만) 걸러 쓴다.
async function loadStudyBlocksInRange(
  supabase: TypedClient,
  range: { startDate: string; endDate: string }
): Promise<StudyBlockRow[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("starts_at, actual_minutes, status, courses(name)")
    .eq("user_id", user.id)
    .eq("tone", "study")
    .gte("starts_at", `${range.startDate}T00:00:00+09:00`)
    .lte("starts_at", `${addDaysIso(range.endDate, 1)}T00:00:00+09:00`);

  if (error) {
    throw new Error(error.message);
  }

  return data ?? [];
}

function sumActualMinutes(rows: StudyBlockRow[]): number {
  return rows.reduce((sum, row) => sum + (row.actual_minutes ?? 0), 0);
}

function completionRatePercentOf(rows: StudyBlockRow[]): number | null {
  const decided = rows.filter((row) => row.status === "completed" || row.status === "incomplete");
  if (decided.length === 0) return null;
  const completed = decided.filter((row) => row.status === "completed").length;
  return Math.round((completed / decided.length) * 100);
}

// "OO년 O학기 · N일째" 형태의 헤더 문구 — 리포트 화면들(/report, /semester/report)에서 공통으로 쓴다.
// 한국 학기 관행(3~8월=1학기, 9~2월=2학기)으로 대략 라벨을 만든다 — 실제 "학기명"을 따로 저장하진 않기 때문.
export function semesterProgressLabel(semester: { startDate: string; endDate: string }): string {
  const year = Number(semester.startDate.slice(0, 4));
  const month = Number(semester.startDate.slice(5, 7));
  const term = month >= 3 && month <= 8 ? "1학기" : "2학기";

  const today = todayDateOnly();
  const displayDay =
    today < semester.startDate ? semester.startDate : today > semester.endDate ? semester.endDate : today;
  const dayCount = daysBetweenIso(semester.startDate, displayDay) + 1;

  return `${year}년 ${term} · ${dayCount}일째`;
}

export type SubjectHours = { courseName: string; minutes: number };

export type SemesterReport = {
  totalMinutes: number;
  dailyAverageMinutes: number;
  previousSemesterDeltaMinutes: number | null; // null이면 비교할 지난 학기 기록이 없음
  subjectHours: SubjectHours[];
  maxStreakDays: number;
  completionRatePercent: number | null; // null이면 완료/미완료로 마무리된 기록이 아직 없음
  durationCorrectionPercent: number | null; // null이면 개인화 보정 데이터(5건 미만)가 부족함
};

export async function loadSemesterReport(
  supabase: TypedClient,
  semester: { startDate: string; endDate: string }
): Promise<SemesterReport> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const [blocks, streakRecord, previousSemester, schedulingStats] = await Promise.all([
    loadStudyBlocksInRange(supabase, semester),
    loadStreakRecord(supabase, semester),
    loadPreviousSemester(supabase),
    supabase
      .from("user_scheduling_stats")
      .select("duration_correction_factor, sample_size")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => data),
  ]);

  const resolvedBlocks = blocks.filter((row) => row.actual_minutes !== null);
  const totalMinutes = sumActualMinutes(resolvedBlocks);

  const today = todayDateOnly();
  const displayEnd = semester.endDate < today ? semester.endDate : today;
  const daysElapsed = Math.max(1, daysBetweenIso(semester.startDate, displayEnd) + 1);
  const dailyAverageMinutes = Math.round(totalMinutes / daysElapsed);

  const subjectTotals = new Map<string, number>();
  for (const block of resolvedBlocks) {
    const courseName = block.courses?.name ?? "기타";
    subjectTotals.set(courseName, (subjectTotals.get(courseName) ?? 0) + (block.actual_minutes ?? 0));
  }
  const subjectHours = [...subjectTotals.entries()]
    .map(([courseName, minutes]) => ({ courseName, minutes }))
    .sort((a, b) => b.minutes - a.minutes);

  let previousSemesterDeltaMinutes: number | null = null;
  if (previousSemester) {
    const previousBlocks = await loadStudyBlocksInRange(supabase, previousSemester);
    const previousTotal = sumActualMinutes(previousBlocks.filter((row) => row.actual_minutes !== null));
    previousSemesterDeltaMinutes = totalMinutes - previousTotal;
  }

  const durationCorrectionPercent =
    schedulingStats && schedulingStats.sample_size >= MIN_SAMPLE_SIZE_FOR_CORRECTION
      ? Math.round((Number(schedulingStats.duration_correction_factor) - 1) * 100)
      : null;

  return {
    totalMinutes,
    dailyAverageMinutes,
    previousSemesterDeltaMinutes,
    subjectHours,
    maxStreakDays: streakRecord.maxStreakDays,
    completionRatePercent: completionRatePercentOf(blocks),
    durationCorrectionPercent,
  };
}

export type HourlyFocusBucket = { hour: number; count: number };

export type FocusPattern = {
  hourlyBuckets: HourlyFocusBucket[]; // 0~23시, 그 시간대에 시작된 "완료" study 블록 개수
  bestHour: number | null; // 가장 많이 몰린 시간대 (표본 없으면 null)
  completionRatePercent: number | null;
  averageFocusMinutes: number | null; // 완료된 세션들의 평균 실제 소요시간
};

export async function loadFocusPattern(
  supabase: TypedClient,
  semester: { startDate: string; endDate: string }
): Promise<FocusPattern> {
  const blocks = await loadStudyBlocksInRange(supabase, semester);
  const completed = blocks.filter((row) => row.status === "completed" && row.actual_minutes !== null);

  const hourCounts = new Map<number, number>();
  for (const block of completed) {
    const hour = toHourKst(block.starts_at);
    hourCounts.set(hour, (hourCounts.get(hour) ?? 0) + 1);
  }

  const hourlyBuckets: HourlyFocusBucket[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    count: hourCounts.get(hour) ?? 0,
  }));

  let bestHour: number | null = null;
  let bestCount = 0;
  for (const bucket of hourlyBuckets) {
    if (bucket.count > bestCount) {
      bestHour = bucket.hour;
      bestCount = bucket.count;
    }
  }

  const averageFocusMinutes =
    completed.length > 0 ? Math.round(sumActualMinutes(completed) / completed.length) : null;

  return {
    hourlyBuckets,
    bestHour,
    completionRatePercent: completionRatePercentOf(blocks),
    averageFocusMinutes,
  };
}

export type ReportSummary = {
  currentStreakDays: number;
  todayMinutes: number;
  thisWeekMinutes: number;
};

// `/report` 메인 화면용 — 학기와 무관하게 "오늘"/"이번 주"만 보는 상시 요약.
export async function loadReportSummary(supabase: TypedClient): Promise<ReportSummary> {
  const today = todayDateOnly();
  const weekStart = addDaysIso(today, -weekdayIndexMonFirst(`${today}T00:00:00+09:00`));

  const [streakInfo, todayBlocks, weekBlocks] = await Promise.all([
    loadStreakInfo(supabase),
    loadStudyBlocksInRange(supabase, { startDate: today, endDate: today }),
    loadStudyBlocksInRange(supabase, { startDate: weekStart, endDate: today }),
  ]);

  return {
    currentStreakDays: streakInfo.currentStreakDays,
    todayMinutes: sumActualMinutes(todayBlocks.filter((row) => row.actual_minutes !== null)),
    thisWeekMinutes: sumActualMinutes(weekBlocks.filter((row) => row.actual_minutes !== null)),
  };
}

export type DailyFocusBucket = { date: string; minutes: number }; // date: YYYY-MM-DD (KST)
export type FocusHistory = { days: DailyFocusBucket[] };

// `/report/history` 히트맵용 — 학기 범위 안에서 "완료"된 study 블록만 날짜별로 합산한다.
export async function loadFocusHistory(
  supabase: TypedClient,
  semester: { startDate: string; endDate: string }
): Promise<FocusHistory> {
  const blocks = await loadStudyBlocksInRange(supabase, semester);
  const completed = blocks.filter((row) => row.status === "completed" && row.actual_minutes !== null);

  const totals = new Map<string, number>();
  for (const block of completed) {
    const date = toDateOnly(block.starts_at);
    totals.set(date, (totals.get(date) ?? 0) + (block.actual_minutes ?? 0));
  }

  const days = [...totals.entries()]
    .map(([date, minutes]) => ({ date, minutes }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return { days };
}

// 히트맵 진하기 기준 — 실제 데이터 분포를 보고 나중에 조정할 수 있게 상수로 분리해둔다.
const LIGHT_MAX_MINUTES = 60;
const MEDIUM_MAX_MINUTES = 150;

function focusHeatmapLevel(minutes: number): FocusHeatmapLevel {
  if (minutes <= 0) return "none";
  if (minutes <= LIGHT_MAX_MINUTES) return "light";
  if (minutes <= MEDIUM_MAX_MINUTES) return "medium";
  return "heavy";
}

// FocusHistory(날짜별 분량)를 FocusHeatmap 컴포넌트가 그대로 받을 수 있는 주 단위 그리드로 바꾼다.
// streak.ts의 buildHeatmapWeeks와 같은 패턴 — 학기 시작일이 속한 주의 월요일부터 시작해서 7일씩 묶는다.
export function buildFocusHeatmapWeeks(
  semester: { startDate: string; endDate: string },
  history: FocusHistory
): FocusHeatmapWeek[] {
  const minutesByDate = new Map(history.days.map((day) => [day.date, day.minutes]));
  const today = todayDateOnly();
  const displayEnd = semester.endDate < today ? semester.endDate : today;

  const startWeekdayMonFirst = weekdayIndexMonFirst(`${semester.startDate}T00:00:00+09:00`);
  let cursor = addDaysIso(semester.startDate, -startWeekdayMonFirst);
  let lastMonth = "";
  const weeks: FocusHeatmapWeek[] = [];

  while (cursor <= displayEnd) {
    const days: FocusHeatmapDay[] = [];
    let monthLabel: string | undefined;

    for (let i = 0; i < 7; i++) {
      const date = addDaysIso(cursor, i);
      days.push({ date, level: focusHeatmapLevel(minutesByDate.get(date) ?? 0) });

      if (i === 0) {
        const monthOfDate = date.slice(0, 7);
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

export type CompletedBlockDetail = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  actualMinutes: number;
};

// `/report/history`에서 히트맵의 특정 날짜를 눌렀을 때 그날 완료 기록을 자세히 보여주기 위한 조회.
export async function loadCompletedBlocksForDate(
  supabase: TypedClient,
  dateIso: string
): Promise<CompletedBlockDetail[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("id, title, starts_at, ends_at, actual_minutes")
    .eq("user_id", user.id)
    .eq("tone", "study")
    .eq("status", "completed")
    .not("actual_minutes", "is", null)
    .gte("starts_at", `${dateIso}T00:00:00+09:00`)
    .lt("starts_at", `${addDaysIso(dateIso, 1)}T00:00:00+09:00`)
    .order("starts_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? [])
    .filter((row): row is typeof row & { actual_minutes: number } => row.actual_minutes !== null)
    .map((row) => ({
      id: row.id,
      title: row.title,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      actualMinutes: row.actual_minutes,
    }));
}
