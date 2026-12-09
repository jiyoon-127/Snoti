import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { loadStreakRecord, loadStreakInfo } from "@/lib/supabase/streak";
import { effectiveSemesterLabel, loadPreviousSemester } from "@/lib/supabase/semesters";
import { todayDateOnly, toDateOnly, weekdayIndexMonFirst } from "@/lib/scheduling/format";
import type { FocusHeatmapDay, FocusHeatmapLevel, FocusHeatmapWeek } from "@/components/features/report/FocusHeatmap";
import {
  buildReportSummary,
  computeDayPeriods,
  computeStudyStats,
  type DayPeriodStat,
  type StudyStatBlock,
  type StudyStats,
} from "@/lib/report/studyStats";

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
  ends_at: string;
  actual_minutes: number | null;
  status: "scheduled" | "completed" | "incomplete";
  completion_method: "focus" | "manual" | "adhoc" | null;
  course_id: string | null;
  courses: { name: string } | null;
  rebalanced_at?: string | null;
  replaced_by_rebalance?: boolean;
};

// 기간(KST 날짜) 안에서 시작된 study 블록을 전부 가져온다 — 계산은 studyStats.ts가 한다.
// 0044 마이그레이션 전이면 재조정 표시 칸 없이 다시 읽는다 — 리포트 화면이 깨지면 안 된다.
async function loadStudyBlocksInRange(
  supabase: TypedClient,
  range: { startDate: string; endDate: string }
): Promise<StudyStatBlock[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const from = `${range.startDate}T00:00:00+09:00`;
  const until = `${addDaysIso(range.endDate, 1)}T00:00:00+09:00`;
  const withTracking = await supabase
    .from("schedule_blocks")
    .select(
      "starts_at, ends_at, actual_minutes, status, completion_method, course_id, courses(name), rebalanced_at, replaced_by_rebalance"
    )
    .eq("user_id", user.id)
    .eq("tone", "study")
    .gte("starts_at", from)
    .lt("starts_at", until);

  let rows: StudyBlockRow[];
  if (!withTracking.error) {
    rows = (withTracking.data ?? []) as unknown as StudyBlockRow[];
  } else {
    const basic = await supabase
      .from("schedule_blocks")
      .select("starts_at, ends_at, actual_minutes, status, completion_method, course_id, courses(name)")
      .eq("user_id", user.id)
      .eq("tone", "study")
      .gte("starts_at", from)
      .lt("starts_at", until);
    if (basic.error) throw new Error(basic.error.message);
    rows = (basic.data ?? []) as unknown as StudyBlockRow[];
  }

  // 과제로 등록한 가져온 하루 종일 마감 표시(0시~다음 날 0시)는 공부 계획이 아니다 — 빼지 않으면 과목별에
  // "남은 계획 24h"가 뜨고, 지나면 "기록 없는 공부"로 잡혔다. 실제 공부가 24시간 넘게 잡히는 일은 없다.
  return rows
    .filter((row) => Date.parse(row.ends_at) - Date.parse(row.starts_at) < 24 * 60 * 60 * 1000)
    .map((row) => ({
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    actualMinutes: row.actual_minutes,
    completionMethod: row.completion_method,
    rebalancedAt: row.rebalanced_at ?? null,
    replacedByRebalance: row.replaced_by_rebalance ?? false,
    courseId: row.course_id,
    courseName: row.courses?.name ?? null,
  }));
}

// 리포트 끝의 "다음 행동" — 돌아보기가 행동으로 이어지게 한다(Li 외, 2010).
export type ReportNextAction = { description: string; label: string; href: string };

// 가장 밀린 과목에서 마감이 가장 가까운 과제에 공부 시간을 잡게 한다. 남은 과제가 없으면 버튼을 안 띄운다.
async function loadLaggingSubjectAction(
  supabase: TypedClient,
  stats: StudyStats
): Promise<ReportNextAction | null> {
  const lagging = stats.laggingSubject;
  if (!lagging?.courseId) return null;
  const { data } = await supabase
    .from("assignments")
    .select("id, title")
    .eq("course_id", lagging.courseId)
    .eq("is_completed", false)
    .gte("due_date", todayDateOnly())
    .order("due_date", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return {
    description: `${lagging.courseName} · ${data.title}`,
    label: "공부 시간 잡기",
    href: `/assignments/${data.id}/place`,
  };
}

// "OO년 O학기 · N일째" 형태의 헤더 문구 — 리포트 화면들(/report, /semester/report)에서 공통으로 쓴다.
// 학기 이름은 학기 탭과 같은 함수로 만든다 — 직접 정한 이름이 있으면 그걸, 없으면 시작일로 계산한 이름을 쓴다.
export function semesterProgressLabel(semester: {
  startDate: string;
  endDate: string;
  customLabel?: string | null;
}): string {
  const today = todayDateOnly();
  const displayDay =
    today < semester.startDate ? semester.startDate : today > semester.endDate ? semester.endDate : today;
  const dayCount = daysBetweenIso(semester.startDate, displayDay) + 1;

  return `${effectiveSemesterLabel(semester)} · ${dayCount}일째`;
}

// 학기 주별 공부 시간 — 학기 리포트 큰 카드의 막대. 1주차는 개강일부터 7일씩 끊는다(달력의 월~일과 다를 수 있다).
export type SemesterWeek = {
  weekNumber: number;
  startDate: string;
  minutes: number;
  isCurrent: boolean;
  isFuture: boolean;
};

export type SemesterReport = {
  stats: StudyStats;
  weeks: SemesterWeek[];
  summary: string;
  nextAction: ReportNextAction | null;
  totalMinutes: number;
  dailyAverageMinutes: number;
  previousSemesterDeltaMinutes: number | null; // null이면 비교할 지난 학기 기록이 없음
  maxStreakDays: number;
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

  const stats = computeStudyStats(blocks, new Date());

  const today = todayDateOnly();
  const displayEnd = semester.endDate < today ? semester.endDate : today;
  const daysElapsed = Math.max(1, daysBetweenIso(semester.startDate, displayEnd) + 1);

  let previousSemesterDeltaMinutes: number | null = null;
  if (previousSemester) {
    const previousBlocks = await loadStudyBlocksInRange(supabase, previousSemester);
    previousSemesterDeltaMinutes = stats.studyMinutes - computeStudyStats(previousBlocks, new Date()).studyMinutes;
  }

  const durationCorrectionPercent =
    schedulingStats && schedulingStats.sample_size >= MIN_SAMPLE_SIZE_FOR_CORRECTION
      ? Math.round((Number(schedulingStats.duration_correction_factor) - 1) * 100)
      : null;

  const now = new Date();
  const weekCount = Math.max(1, Math.ceil((daysBetweenIso(semester.startDate, semester.endDate) + 1) / 7));
  const weeks: SemesterWeek[] = Array.from({ length: weekCount }, (_, index) => {
    const startDate = addDaysIso(semester.startDate, index * 7);
    const endDate = addDaysIso(startDate, 6);
    return {
      weekNumber: index + 1,
      startDate,
      minutes: computeStudyStats(
        blocks.filter((block) => {
          const date = toDateOnly(block.startsAt);
          return date >= startDate && date <= endDate;
        }),
        now
      ).studyMinutes,
      isCurrent: today >= startDate && today <= endDate,
      isFuture: startDate > today,
    };
  });

  return {
    stats,
    weeks,
    summary: buildReportSummary(stats, "이번 학기"),
    nextAction: await loadLaggingSubjectAction(supabase, stats),
    totalMinutes: stats.studyMinutes,
    dailyAverageMinutes: Math.round(stats.studyMinutes / daysElapsed),
    previousSemesterDeltaMinutes,
    maxStreakDays: streakRecord.maxStreakDays,
    durationCorrectionPercent,
  };
}

export type FocusPattern = {
  periods: DayPeriodStat[]; // 아침·오후·저녁·밤의 계획 대비 실행 비율
  best: DayPeriodStat | null; // 계획이 충분한 구간 중 실행 비율이 가장 높은 곳 (없으면 null)
  executionRate: number | null;
  averageFocusMinutes: number | null; // 집중 모드로 끝낸 공부의 평균 실제 시간
};

export async function loadFocusPattern(
  supabase: TypedClient,
  semester: { startDate: string; endDate: string }
): Promise<FocusPattern> {
  const blocks = await loadStudyBlocksInRange(supabase, semester);
  const now = new Date();
  const { periods, best } = computeDayPeriods(blocks, now);

  const focused = blocks.filter(
    (block) => block.status === "completed" && block.actualMinutes !== null && block.completionMethod !== "manual"
  );
  const averageFocusMinutes =
    focused.length > 0
      ? Math.round(focused.reduce((sum, block) => sum + (block.actualMinutes ?? 0), 0) / focused.length)
      : null;

  return {
    periods,
    best,
    executionRate: computeStudyStats(blocks, now).executionRate,
    averageFocusMinutes,
  };
}

// 이번 주 요일별 공부 시간(월~일) — 리포트 큰 카드의 막대. 공부 시간 정의는 전체 합계와 같다(computeStudyStats).
export type WeeklyDay = {
  date: string; // YYYY-MM-DD (KST)
  weekdayLabel: string; // "월"
  minutes: number;
  isToday: boolean;
  isFuture: boolean;
};

const MON_FIRST_WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

export type WeeklyReport = {
  rangeLabel: string; // "11/2 ~ 11/8"
  days: WeeklyDay[];
  stats: StudyStats;
  summary: string;
  nextAction: ReportNextAction | null;
  currentStreakDays: number;
  todayMinutes: number;
  // 지난주 같은 시점까지의 공부 시간 — 주 초반에 지난주 전체와 비교하면 공정하지 않아서.
  previousWeekSamePointMinutes: number;
};

function shortDateLabel(dateIso: string): string {
  return `${Number(dateIso.slice(5, 7))}/${Number(dateIso.slice(8, 10))}`;
}

// `/report` 메인 — 이번 주(월~일) 리포트.
export async function loadWeeklyReport(supabase: TypedClient): Promise<WeeklyReport> {
  const now = new Date();
  const today = todayDateOnly();
  const weekStart = addDaysIso(today, -weekdayIndexMonFirst(`${today}T00:00:00+09:00`));
  const weekEnd = addDaysIso(weekStart, 6);

  const [streakInfo, blocks, previousBlocks] = await Promise.all([
    loadStreakInfo(supabase),
    loadStudyBlocksInRange(supabase, { startDate: weekStart, endDate: weekEnd }),
    loadStudyBlocksInRange(supabase, { startDate: addDaysIso(weekStart, -7), endDate: addDaysIso(weekStart, -1) }),
  ]);

  const stats = computeStudyStats(blocks, now);
  const samePoint = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const previousSoFar = previousBlocks.filter((block) => Date.parse(block.startsAt) <= samePoint);

  const days: WeeklyDay[] = MON_FIRST_WEEKDAY_LABELS.map((weekdayLabel, index) => {
    const date = addDaysIso(weekStart, index);
    return {
      date,
      weekdayLabel,
      minutes: computeStudyStats(
        blocks.filter((block) => toDateOnly(block.startsAt) === date),
        now
      ).studyMinutes,
      isToday: date === today,
      isFuture: date > today,
    };
  });

  return {
    rangeLabel: `${shortDateLabel(weekStart)} ~ ${shortDateLabel(weekEnd)}`,
    days,
    stats,
    summary: buildReportSummary(stats, "이번 주"),
    nextAction: await loadLaggingSubjectAction(supabase, stats),
    currentStreakDays: streakInfo.currentStreakDays,
    todayMinutes: computeStudyStats(
      blocks.filter((block) => toDateOnly(block.startsAt) === today),
      now
    ).studyMinutes,
    previousWeekSamePointMinutes: computeStudyStats(previousSoFar, now).studyMinutes,
  };
}

export type DailyFocusBucket = { date: string; minutes: number }; // date: YYYY-MM-DD (KST)
export type FocusHistory = { days: DailyFocusBucket[] };

// `/report/history` 히트맵용 — 학기 범위 안에서 실제로 한 시간이 있는 study 블록을 날짜별로 합산한다.
// 주간·학기 합계(computeStudyStats)와 같은 기준 — 중간에 못 끝낸(미완료) 공부도 한 만큼은 더한다.
export async function loadFocusHistory(
  supabase: TypedClient,
  semester: { startDate: string; endDate: string }
): Promise<FocusHistory> {
  const blocks = await loadStudyBlocksInRange(supabase, semester);
  const completed = blocks.filter((row) => (row.actualMinutes ?? 0) > 0); // "못 함"으로 표시한 0분 기록은 뺀다

  const totals = new Map<string, number>();
  for (const block of completed) {
    const date = toDateOnly(block.startsAt);
    totals.set(date, (totals.get(date) ?? 0) + (block.actualMinutes ?? 0));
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

// `/report/history`에서 히트맵의 특정 날짜를 눌렀을 때 그날 공부 기록(미완료라도 실제로 한 시간이 있으면 포함)을 자세히 보여주기 위한 조회.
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
    .gt("actual_minutes", 0) // "못 함"으로 표시한 0분 기록은 목록에 "0m"으로 나와서 뺀다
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
