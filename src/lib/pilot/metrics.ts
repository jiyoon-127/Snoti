// 파일럿 지표 계산(작업 명세서 #25) — README "측정하는 지표" 표의 4개 지표를 실제 숫자로 만든다.
// DB 조회와 분리된 순수 함수라, 행 배열만 넘기면 어디서든(관리자 API, 테스트 스크립트) 같은 결과가 나온다.
import { addDaysIso, toDateOnly } from "@/lib/scheduling/format";

export type ExperimentGroup = "reasons_shown" | "reasons_hidden";

export type MetricsUser = { id: string; createdAt: string; experimentGroup: ExperimentGroup };
export type MetricsBlock = { userId: string; endsAt: string; status: "scheduled" | "completed" | "incomplete" };
export type MetricsVisit = { userId: string; visitDate: string };
export type MetricsQuickTask = { userId: string; category: "course" | "club" | "appointment" | "other" };

// 비율 지표 하나 — 분모가 0이면 rate는 null(아직 측정 불가)로 둬서 "0%"와 헷갈리지 않게 한다.
export type Ratio = { numerator: number; denominator: number; rate: number | null };

export type PilotMetrics = {
  userCount: number;
  groupCounts: Record<ExperimentGroup, number>;
  executionRate: Ratio & { byGroup: Record<ExperimentGroup, Ratio> };
  week2Retention: Ratio;
  // 이유 보임 그룹 실행률 - 숨김 그룹 실행률 (%p). 한쪽이라도 측정 불가면 null.
  reasonEffectPp: number | null;
  calendarIntegrationRate: Ratio;
};

export const TARGETS = {
  executionRate: 0.6,
  week2Retention: 0.4,
  reasonEffectPp: 10,
  calendarIntegrationRate: 0.2,
} as const;

// 2주차 = 가입일을 1일차로 셌을 때 8~14일차. 이 7일 중 3일 이상 앱을 열었으면 "재방문"으로 본다.
const WEEK2_FIRST_DAY = 8;
const WEEK2_LAST_DAY = 14;
const WEEK2_MIN_VISIT_DAYS = 3;

function ratio(numerator: number, denominator: number): Ratio {
  return { numerator, denominator, rate: denominator > 0 ? numerator / denominator : null };
}

export function computePilotMetrics(input: {
  users: MetricsUser[];
  blocks: MetricsBlock[]; // AI가 배치한 학습 블록만 넘긴다
  visits: MetricsVisit[];
  quickTasks: MetricsQuickTask[];
  now: Date;
}): PilotMetrics {
  const { users, blocks, visits, quickTasks, now } = input;
  const groupByUser = new Map(users.map((user) => [user.id, user.experimentGroup]));
  const nowIso = now.toISOString();
  const today = toDateOnly(nowIso);

  const groupCounts: Record<ExperimentGroup, number> = { reasons_shown: 0, reasons_hidden: 0 };
  for (const user of users) groupCounts[user.experimentGroup] += 1;

  // 1) 배치 실행률 — 이미 끝난 시각의 블록만 센다(아직 오지 않은 블록은 "안 했다"로 볼 수 없음).
  const executed: Record<ExperimentGroup | "all", { done: number; total: number }> = {
    all: { done: 0, total: 0 },
    reasons_shown: { done: 0, total: 0 },
    reasons_hidden: { done: 0, total: 0 },
  };
  for (const block of blocks) {
    const group = groupByUser.get(block.userId);
    // DB 시각은 "+00:00", now는 "Z" 형식이라 문자열 비교 대신 숫자로 비교한다.
    if (!group || Date.parse(block.endsAt) > now.getTime()) continue;
    const isDone = block.status === "completed";
    for (const key of ["all", group] as const) {
      executed[key].total += 1;
      if (isDone) executed[key].done += 1;
    }
  }
  const byGroup = {
    reasons_shown: ratio(executed.reasons_shown.done, executed.reasons_shown.total),
    reasons_hidden: ratio(executed.reasons_hidden.done, executed.reasons_hidden.total),
  };

  // 2) 2주차 재방문율 — 가입한 지 14일이 다 지난 사용자만 분모에 넣는다.
  const visitDatesByUser = new Map<string, Set<string>>();
  for (const visit of visits) {
    if (!visitDatesByUser.has(visit.userId)) visitDatesByUser.set(visit.userId, new Set());
    visitDatesByUser.get(visit.userId)!.add(visit.visitDate);
  }
  let eligible = 0;
  let retained = 0;
  for (const user of users) {
    const signupDate = toDateOnly(user.createdAt);
    const week2Start = addDaysIso(signupDate, WEEK2_FIRST_DAY - 1);
    const week2End = addDaysIso(signupDate, WEEK2_LAST_DAY - 1);
    if (week2End >= today) continue; // 2주차가 아직 안 끝남
    eligible += 1;
    const dates = visitDatesByUser.get(user.id) ?? new Set<string>();
    const week2Days = [...dates].filter((date) => date >= week2Start && date <= week2End).length;
    if (week2Days >= WEEK2_MIN_VISIT_DAYS) retained += 1;
  }

  // 3) 배치 이유 노출 효과
  const shownRate = byGroup.reasons_shown.rate;
  const hiddenRate = byGroup.reasons_hidden.rate;
  const reasonEffectPp =
    shownRate !== null && hiddenRate !== null ? Math.round((shownRate - hiddenRate) * 1000) / 10 : null;

  // 4) 캘린더 통합 사용률 — 빠른 입력 중 과목과 무관한(동아리/약속/기타) 항목의 비율
  const pilotQuickTasks = quickTasks.filter((task) => groupByUser.has(task.userId));
  const nonCourse = pilotQuickTasks.filter((task) => task.category !== "course").length;

  return {
    userCount: users.length,
    groupCounts,
    executionRate: { ...ratio(executed.all.done, executed.all.total), byGroup },
    week2Retention: ratio(retained, eligible),
    reasonEffectPp,
    calendarIntegrationRate: ratio(nonCourse, pilotQuickTasks.length),
  };
}
