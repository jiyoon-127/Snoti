import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { loadStreakRecord } from "@/lib/supabase/streak";
import { loadPreviousSemester } from "@/lib/supabase/semesters";
import { todayDateOnly, toHourKst } from "@/lib/scheduling/format";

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
