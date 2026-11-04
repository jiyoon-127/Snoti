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

// ───────────── 파일럿 측정 보완 지표 (검증 계획 2·6절, 마이그레이션 0043) ─────────────

export type MeasurementBlock = {
  id: string;
  userId: string;
  startsAt: string;
  endsAt: string;
  status: "scheduled" | "completed" | "incomplete";
  actualMinutes: number | null;
  completionMethod: "focus" | "manual" | "adhoc" | null;
  originallyAiPlaced: boolean;
};
export type MeasurementEvent = {
  userId: string;
  kind: string;
  blockId: string | null;
  detail: { trigger?: string; choice?: string; count?: number };
};
export type MeasurementAlert = { blockId: string; outcome: "pending" | "acted" | "ignored" | "void" };

export type StudyExecution = {
  plannedMinutes: number;
  executedMinutes: number;
  unrecordedMinutes: number;
  // 실제 수행 분 ÷ 기록된 예정 분 (미기록 블록은 분모에서 뺀다 — "안 함"과 "기록 안 함"을 섞지 않으려고)
  recordedRate: number | null;
  // 실제 수행 분 ÷ 전체 예정 분 (미기록을 "안 함"으로 보는 보수적 값)
  overallRate: number | null;
  // 미기록 예정 분 ÷ 전체 예정 분
  unrecordedShare: number | null;
  // 집중 모드로 완료한 분만 센 이행률 (앱 없이 "완료"는 자기보고라 따로 본다)
  focusOnlyRate: number | null;
  // 사용자별 recordedRate의 중앙값 — 열성 사용자 한두 명이 평균을 끌어올리지 않게
  userMedianRate: number | null;
  completedByMethod: { focus: number; manual: number; unknown: number };
};

export type AiAcceptance = Ratio & { moved: number; split: number; deleted: number };

export type RebalanceChoices = {
  // trigger → choice → 횟수
  byTrigger: Record<string, Record<string, number>>;
  // 받아들인 선택 ÷ (받아들임 + 거절). "완료(앱 없이 했음)"는 재조정 판단이 아니라 뺀다.
  acceptance: Ratio;
};

export type AlertEffect = {
  responseRate: Ratio;
  alertedBlocksRate: number | null;
  notAlertedBlocksRate: number | null;
};

export type MeasurementMetrics = {
  studyExecution: StudyExecution;
  aiAcceptance: AiAcceptance;
  rebalance: RebalanceChoices;
  alerts: AlertEffect;
};

const ACCEPTED_CHOICES = new Set(["rebalanced", "manual", "moved_study", "moved"]);
const REJECTED_CHOICES = new Set(["dismissed", "appointment_only", "kept", "skipped"]);
const AI_EDIT_KINDS = new Set(["ai_block_moved", "ai_block_split", "ai_block_deleted"]);

function plannedMinutesOf(block: MeasurementBlock): number {
  return Math.max(Math.round((Date.parse(block.endsAt) - Date.parse(block.startsAt)) / 60000), 0);
}

// 이행에 해당하는 분: 완료는 min(실제, 예정)(실제가 없으면 예정만큼), 미완료는 min(실제, 예정), 예정 상태는 미기록.
function executedMinutesOf(block: MeasurementBlock): number | null {
  const planned = plannedMinutesOf(block);
  if (block.status === "completed") return Math.min(block.actualMinutes ?? planned, planned);
  if (block.status === "incomplete") return Math.min(block.actualMinutes ?? 0, planned);
  return null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function rateOf(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

export function computeMeasurementMetrics(input: {
  blocks: MeasurementBlock[]; // 파일럿 참가자의 study 블록 전부
  events: MeasurementEvent[];
  alerts: MeasurementAlert[];
  now: Date;
}): MeasurementMetrics {
  const { blocks, events, alerts, now } = input;
  // 즉석 기록(adhoc)은 미리 계획한 공부가 아니라 이행률에서 뺀다. 아직 안 끝난 블록도 뺀다.
  const ended = blocks.filter(
    (block) => block.completionMethod !== "adhoc" && Date.parse(block.endsAt) <= now.getTime()
  );

  // 1) 학습 이행률(분 기준)
  let planned = 0;
  let executed = 0;
  let unrecorded = 0;
  let focusExecuted = 0;
  const completedByMethod = { focus: 0, manual: 0, unknown: 0 };
  const perUser = new Map<string, { executed: number; recordedPlanned: number }>();
  for (const block of ended) {
    const plannedMinutes = plannedMinutesOf(block);
    const executedMinutes = executedMinutesOf(block);
    planned += plannedMinutes;
    if (block.status === "completed") {
      if (block.completionMethod === "focus") completedByMethod.focus += 1;
      else if (block.completionMethod === "manual") completedByMethod.manual += 1;
      else completedByMethod.unknown += 1;
    }
    if (executedMinutes === null) {
      unrecorded += plannedMinutes;
      continue;
    }
    executed += executedMinutes;
    if (block.completionMethod !== "manual") focusExecuted += executedMinutes;
    const user = perUser.get(block.userId) ?? { executed: 0, recordedPlanned: 0 };
    user.executed += executedMinutes;
    user.recordedPlanned += plannedMinutes;
    perUser.set(block.userId, user);
  }
  const recordedPlanned = planned - unrecorded;
  const userRates = [...perUser.values()]
    .filter((user) => user.recordedPlanned > 0)
    .map((user) => user.executed / user.recordedPlanned);

  // 2) AI 추천 수용률 — 처음 AI가 배치한 블록 중 사용자가 직접 옮기기/나누기/지우기를 하지 않은 비율.
  // 나누기·지우기는 원래 행이 사라지므로, 지금 남아 있지 않은 블록은 기록(이벤트)으로 분모에 더한다.
  const aiBlockIds = new Set(blocks.filter((block) => block.originallyAiPlaced).map((block) => block.id));
  const editedIds = new Set<string>();
  const editCounts = { moved: 0, split: 0, deleted: 0 };
  for (const event of events) {
    if (!AI_EDIT_KINDS.has(event.kind) || !event.blockId) continue;
    if (editedIds.has(event.blockId)) continue;
    // 옮긴 블록은 행이 남아 있으니, 처음부터 AI가 배치한 블록일 때만 센다(재배치로 나중에 AI 표시가 붙은 블록 제외).
    if (event.kind === "ai_block_moved" && !aiBlockIds.has(event.blockId)) continue;
    editedIds.add(event.blockId);
    if (event.kind === "ai_block_moved") editCounts.moved += 1;
    if (event.kind === "ai_block_split") editCounts.split += 1;
    if (event.kind === "ai_block_deleted") editCounts.deleted += 1;
  }
  const goneEdited = [...editedIds].filter((id) => !aiBlockIds.has(id)).length;
  const aiTotal = aiBlockIds.size + goneEdited;

  // 3) 재조정 선택
  const byTrigger: Record<string, Record<string, number>> = {};
  let accepted = 0;
  let rejected = 0;
  for (const event of events) {
    if (event.kind !== "rebalance_choice") continue;
    const trigger = event.detail.trigger ?? "unknown";
    const choice = event.detail.choice ?? "unknown";
    byTrigger[trigger] = byTrigger[trigger] ?? {};
    byTrigger[trigger][choice] = (byTrigger[trigger][choice] ?? 0) + 1;
    if (ACCEPTED_CHOICES.has(choice)) accepted += 1;
    if (REJECTED_CHOICES.has(choice)) rejected += 1;
  }

  // 4) 알림 — 반응률, 알림이 간 블록과 안 간 블록의 이행률(관찰 비교라 인과로 보지 않는다)
  const acted = alerts.filter((alert) => alert.outcome === "acted").length;
  const ignored = alerts.filter((alert) => alert.outcome === "ignored").length;
  const alertedIds = new Set(alerts.map((alert) => alert.blockId));
  const recordedEnded = ended.filter((block) => executedMinutesOf(block) !== null);
  const groupRate = (group: MeasurementBlock[]) =>
    rateOf(
      group.reduce((sum, block) => sum + (executedMinutesOf(block) ?? 0), 0),
      group.reduce((sum, block) => sum + plannedMinutesOf(block), 0)
    );

  return {
    studyExecution: {
      plannedMinutes: planned,
      executedMinutes: executed,
      unrecordedMinutes: unrecorded,
      recordedRate: rateOf(executed, recordedPlanned),
      overallRate: rateOf(executed, planned),
      unrecordedShare: rateOf(unrecorded, planned),
      focusOnlyRate: rateOf(focusExecuted, recordedPlanned),
      userMedianRate: median(userRates),
      completedByMethod,
    },
    aiAcceptance: { ...ratio(aiTotal - editedIds.size, aiTotal), ...editCounts },
    rebalance: { byTrigger, acceptance: ratio(accepted, accepted + rejected) },
    alerts: {
      responseRate: ratio(acted, acted + ignored),
      alertedBlocksRate: groupRate(recordedEnded.filter((block) => alertedIds.has(block.id))),
      notAlertedBlocksRate: groupRate(recordedEnded.filter((block) => !alertedIds.has(block.id))),
    },
  };
}
