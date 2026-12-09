// 리포트와 파일럿 지표가 함께 쓰는 공부 통계 계산. DB 호출이 없는 순수 함수라 테스트하기 쉽고,
// 사용자가 보는 숫자와 분석 숫자의 정의가 달라지지 않는다 (파일럿 검증 계획 2절).
import { toHourKst } from "@/lib/scheduling/format";

export type StudyStatBlock = {
  startsAt: string;
  endsAt: string;
  status: "scheduled" | "completed" | "incomplete";
  actualMinutes: number | null;
  completionMethod: "focus" | "manual" | "adhoc" | null;
  rebalancedAt?: string | null;
  replacedByRebalance?: boolean;
  courseId?: string | null;
  courseName?: string | null;
};

export function plannedMinutesOf(block: Pick<StudyStatBlock, "startsAt" | "endsAt">): number {
  return Math.max(Math.round((Date.parse(block.endsAt) - Date.parse(block.startsAt)) / 60000), 0);
}

// 계획 대비 실행을 따질 수 있는 공부인가: 즉석 기록은 미리 계획한 공부가 아니라 빼고, 아직 시간이 안 된
// 공부는 뺀다(시간이 안 됐어도 먼저 끝냈으면 넣는다).
export function isPlanEvaluable(block: StudyStatBlock, nowMs: number): boolean {
  if (block.completionMethod === "adhoc") return false;
  return block.status !== "scheduled" || Date.parse(block.endsAt) <= nowMs;
}

// 한 공부의 예정 분과 실행 분. executed가 null이면 아무 표시 없이 시간이 지난 "미기록"이다.
// 다시 배치되어 대체된 공부는 남은 시간이 새 공부의 계획으로 넘어갔으니, 실제로 한 만큼만 계획으로 본다.
export function planAndExecutedOf(block: StudyStatBlock): { planned: number; executed: number | null } {
  const planned = plannedMinutesOf(block);
  if (block.status === "scheduled") return { planned, executed: null };
  if (block.replacedByRebalance) {
    const done = Math.min(block.actualMinutes ?? 0, planned);
    return { planned: done, executed: done };
  }
  if (block.status === "completed") return { planned, executed: Math.min(block.actualMinutes ?? planned, planned) };
  return { planned, executed: Math.min(block.actualMinutes ?? 0, planned) };
}

export type SubjectStat = {
  courseId: string | null;
  courseName: string;
  studyMinutes: number;
  plannedMinutes: number; // 기록된 계획만
  executedMinutes: number;
  // 아직 시간이 안 된 계획(이번 주·이번 학기 안) — 공부 기록이 아직 없는 과목도 과목별 목록에 보이게.
  remainingMinutes: number;
  rate: number | null;
};

export type RecoveryStat = {
  rebalanced: number; // 다시 배치된 공부
  done: number; // 그중 완료
  pending: number; // 아직 시간이 안 된 것
  notDone: number; // 시간이 지났는데 못 했거나 기록이 없는 것
};

export type StudyStats = {
  studyMinutes: number; // 실제로 한 시간 합 (즉석 기록 포함)
  focusMinutes: number; // 그중 집중 모드로 잰 시간
  manualMinutes: number; // 그중 앱 없이 "완료"로 표시한 시간 (계획 시간으로 기록된 자기보고)
  plannedMinutes: number; // 기록 여부와 무관한 전체 계획
  executedMinutes: number;
  unrecordedMinutes: number;
  unrecordedCount: number;
  executionRate: number | null; // 실행 분 ÷ 기록된 계획 분
  recovery: RecoveryStat;
  subjects: SubjectStat[]; // 공부 시간 많은 순
  laggingSubject: SubjectStat | null;
};

// "밀린 과목"으로 짚으려면 계획이 이 정도는 있어야 하고, 실행 비율이 이보다 낮아야 한다.
const LAGGING_MIN_PLANNED_MINUTES = 60;
const LAGGING_MAX_RATE = 0.8;

function rateOf(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

export function computeStudyStats(blocks: StudyStatBlock[], now: Date): StudyStats {
  const nowMs = now.getTime();
  let studyMinutes = 0;
  let manualMinutes = 0;
  let plannedMinutes = 0;
  let executedMinutes = 0;
  let unrecordedMinutes = 0;
  let unrecordedCount = 0;
  const recovery: RecoveryStat = { rebalanced: 0, done: 0, pending: 0, notDone: 0 };
  const subjects = new Map<string, SubjectStat>();

  const subjectOf = (block: StudyStatBlock): SubjectStat => {
    const key = block.courseId ?? "none";
    let subject = subjects.get(key);
    if (!subject) {
      subject = {
        courseId: block.courseId ?? null,
        courseName: block.courseName ?? "과목 없는 공부",
        studyMinutes: 0,
        plannedMinutes: 0,
        executedMinutes: 0,
        remainingMinutes: 0,
        rate: null,
      };
      subjects.set(key, subject);
    }
    return subject;
  };

  for (const block of blocks) {
    if (block.actualMinutes !== null) {
      studyMinutes += block.actualMinutes;
      if (block.completionMethod === "manual") manualMinutes += block.actualMinutes;
      subjectOf(block).studyMinutes += block.actualMinutes;
    }

    if (block.rebalancedAt && !block.replacedByRebalance) {
      recovery.rebalanced += 1;
      if (block.status === "completed") recovery.done += 1;
      else if (block.status === "scheduled" && Date.parse(block.endsAt) > nowMs) recovery.pending += 1;
      else recovery.notDone += 1;
    }

    if (block.status === "scheduled" && Date.parse(block.endsAt) > nowMs && !block.replacedByRebalance) {
      subjectOf(block).remainingMinutes += plannedMinutesOf(block);
    }

    if (!isPlanEvaluable(block, nowMs)) continue;
    const { planned, executed } = planAndExecutedOf(block);
    plannedMinutes += planned;
    if (executed === null) {
      unrecordedMinutes += planned;
      unrecordedCount += 1;
      continue;
    }
    executedMinutes += executed;
    const subject = subjectOf(block);
    subject.plannedMinutes += planned;
    subject.executedMinutes += executed;
  }

  const subjectList = [...subjects.values()]
    .map((subject) => ({ ...subject, rate: rateOf(subject.executedMinutes, subject.plannedMinutes) }))
    .sort((a, b) => b.studyMinutes - a.studyMinutes || b.remainingMinutes - a.remainingMinutes);

  const laggingSubject =
    subjectList
      .filter(
        (subject) =>
          subject.courseId !== null &&
          subject.plannedMinutes >= LAGGING_MIN_PLANNED_MINUTES &&
          subject.rate !== null &&
          subject.rate < LAGGING_MAX_RATE
      )
      .sort((a, b) => (a.rate as number) - (b.rate as number))[0] ?? null;

  return {
    studyMinutes,
    focusMinutes: studyMinutes - manualMinutes,
    manualMinutes,
    plannedMinutes,
    executedMinutes,
    unrecordedMinutes,
    unrecordedCount,
    executionRate: rateOf(executedMinutes, plannedMinutes - unrecordedMinutes),
    recovery,
    subjects: subjectList,
    laggingSubject,
  };
}

// ───────────── 시간대별 실행 비율 ─────────────
export type DayPeriodKey = "morning" | "afternoon" | "evening" | "night";
export type DayPeriodStat = {
  key: DayPeriodKey;
  label: string;
  plannedBlocks: number;
  plannedMinutes: number;
  executedMinutes: number;
  rate: number | null;
  // 그 시간대에 실제로 한 공부 시간 — 계획 실행률과 달리 즉석 공부("바로 집중하기")도 포함한다.
  studyMinutes: number;
};

const DAY_PERIODS: { key: DayPeriodKey; label: string; from: number; to: number }[] = [
  { key: "morning", label: "아침", from: 6, to: 12 },
  { key: "afternoon", label: "오후", from: 12, to: 18 },
  { key: "evening", label: "저녁", from: 18, to: 24 },
  { key: "night", label: "밤", from: 0, to: 6 },
];

// 표본이 적을 때 우연히 1등이 되지 않게, 계획이 이만큼 있는 구간만 비교한다.
export const MIN_BLOCKS_FOR_BEST_PERIOD = 5;

export function computeDayPeriods(
  blocks: StudyStatBlock[],
  now: Date
): { periods: DayPeriodStat[]; best: DayPeriodStat | null } {
  const nowMs = now.getTime();
  const periods: DayPeriodStat[] = DAY_PERIODS.map(({ key, label }) => ({
    key,
    label,
    plannedBlocks: 0,
    plannedMinutes: 0,
    executedMinutes: 0,
    rate: null,
    studyMinutes: 0,
  }));
  const periodOf = (block: StudyStatBlock) => {
    const hour = toHourKst(block.startsAt);
    return periods[DAY_PERIODS.findIndex((period) => hour >= period.from && hour < period.to)];
  };

  // 공부 시간은 리포트 합계(computeStudyStats)와 같은 기준 — 실제로 한 시간이 있으면 계획 여부와 상관없이 더한다.
  for (const block of blocks) {
    if (block.actualMinutes !== null) periodOf(block).studyMinutes += block.actualMinutes;
  }

  for (const block of blocks) {
    if (!isPlanEvaluable(block, nowMs) || block.replacedByRebalance) continue;
    const { planned, executed } = planAndExecutedOf(block);
    if (executed === null) continue; // 미기록은 시간대 판단에서 뺀다
    const period = periodOf(block);
    period.plannedBlocks += 1;
    period.plannedMinutes += planned;
    period.executedMinutes += executed;
  }

  for (const period of periods) period.rate = rateOf(period.executedMinutes, period.plannedMinutes);

  const best =
    periods
      .filter((period) => period.plannedBlocks >= MIN_BLOCKS_FOR_BEST_PERIOD && period.rate !== null)
      .sort((a, b) => (b.rate as number) - (a.rate as number))[0] ?? null;

  return { periods, best };
}

// ───────────── 한 줄 요약 ─────────────
// 사람이 아니라 과제에 대해 말하고(Kluger & DeNisi, 1996), 못 한 것보다 회복을 먼저 말한다.
// 점수·등급 표현은 쓰지 않는다.
export function buildReportSummary(stats: StudyStats, periodLabel: string): string {
  const parts: string[] = [];
  if (stats.executionRate !== null) {
    parts.push(`${periodLabel} 계획의 ${Math.round(stats.executionRate * 100)}%를 했어요.`);
  } else if (stats.studyMinutes > 0) {
    parts.push(`${periodLabel} 공부 기록이 쌓이고 있어요.`);
  } else {
    parts.push(`${periodLabel} 아직 끝난 공부 일정이 없어요.`);
  }

  const { rebalanced, done, pending } = stats.recovery;
  if (rebalanced > 0) {
    const pendingNote = pending > 0 ? ` ${pending}개는 앞으로 남아 있어요.` : "";
    parts.push(
      done > 0
        ? `틀어진 공부 ${rebalanced}개를 다시 배치해서 ${done}개를 해냈어요.${pendingNote}`
        : `틀어진 공부 ${rebalanced}개를 다시 배치했어요.${pendingNote}`
    );
  }

  if (stats.laggingSubject) parts.push(`가장 많이 밀린 과목: ${stats.laggingSubject.courseName}`);
  return parts.join(" ");
}
