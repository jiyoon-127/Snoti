// 약속을 "넣기 전에" 그 시간에 잡혀 있던 공부를 미리 다른 빈 시간으로 옮기는 계산.
// 예전 재배치는 캘린더에서 겹친 걸 발견한 "뒤에" 블록 하나씩 고치는 방식이라, "나 내일 약속 생겼어"처럼
// 미리 아는 일정도 일단 겹치게 넣고 나서 하나하나 옮겨야 했다. 여기서는 약속 시간과 겹치는 공부를
// 한꺼번에 찾아 placeStudyBlocks로 새 자리를 같이 계산한다 (서로 같은 자리를 차지하지 않게).
// Supabase 호출이 없는 순수 함수라 DB 없이 테스트할 수 있다.

import { placeStudyBlocks, type PlacedBlock, type SleepSchedule } from "./placeStudyBlocks";

// 아직 하지 않은, 사용자가 고정하지 않은, 앞으로 남은 공부만 옮긴다 — 수업·다른 약속·루틴은
// 원래 시간이 정해진 일이라 건드리지 않는다.
export type RebalanceCandidateBlock = {
  id: string;
  title: string;
  tone: string;
  status: string;
  isLocked: boolean;
  startsAt: string;
  endsAt: string;
  courseId: string | null;
  // 연결된 과제의 마감 시각(KST ISO). 있으면 그 전까지만 옮긴다.
  deadlineAt: string | null;
};

export type AppointmentRange = { startsAt: string; endsAt: string };

export type BlockMove = { blockId: string; placed: PlacedBlock[] };

export type AppointmentRebalancePlan = {
  moves: BlockMove[];
  // 빈 시간이 부족해서 다 옮기지 못한 블록 — 원래 자리에 그대로 둔다.
  stuckBlockIds: string[];
  // 연결된 과제 마감이 이미 지나서 옮길 수 없는 블록.
  expiredBlockIds: string[];
};

// 마감 없는 공부(빠른 입력의 개인 할 일 등)는 원래 날짜에서 이만큼 뒤까지 옮길 수 있게 한다.
const FALLBACK_DUE_DAYS_AFTER_ORIGINAL = 3;

function overlaps(a: AppointmentRange, b: AppointmentRange): boolean {
  return Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.startsAt) < Date.parse(a.endsAt);
}

function kstDateOf(iso: string): string {
  return new Date(Date.parse(iso) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function addDays(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function findDisplacedStudyBlocks<T extends RebalanceCandidateBlock>(
  blocks: T[],
  appointment: AppointmentRange,
  now: string
): T[] {
  return blocks.filter(
    (block) =>
      block.tone === "study" &&
      block.status === "scheduled" &&
      !block.isLocked &&
      Date.parse(block.startsAt) > Date.parse(now) &&
      overlaps(block, appointment)
  );
}

// "하루 종일" 약속 — 그날 0시부터 다음 날 0시까지를 통째로 비운다.
export function allDayRange(dateIso: string): AppointmentRange {
  return { startsAt: `${dateIso}T00:00:00+09:00`, endsAt: `${addDays(dateIso, 1)}T00:00:00+09:00` };
}

// 공부 일정 여러 개를 한꺼번에 빈 시간으로 옮길 자리를 계산한다 (서로 같은 자리를 차지하지 않게).
// 약속을 넣기 전(extraBusy=약속 시간), 못 한 공부를 다시 배치할 때, 과제 마감이 앞당겨졌을 때 같이 쓴다.
export function planStudyBlockMoves(input: {
  semester: { startDate: string; endDate: string };
  // 사용자의 모든 일정(옮길 블록 포함) — 옮길 블록은 여기서 빼고 나머지를 "이미 찬 시간"으로 쓴다.
  allBlocks: { id: string; startsAt: string; endsAt: string }[];
  blocksToMove: RebalanceCandidateBlock[];
  extraBusy?: AppointmentRange[];
  dailyMaxMinutes: number;
  sleep?: SleepSchedule | null;
  now?: string;
}): AppointmentRebalancePlan {
  const now = input.now ?? new Date().toISOString();
  const today = kstDateOf(now);
  // 마감이 이미 지난 공부는 옮길 곳이 없다 — 따로 알려준다.
  const expiredBlockIds = input.blocksToMove
    .filter((block) => block.deadlineAt && Date.parse(block.deadlineAt) <= Date.parse(now))
    .map((block) => block.id);
  const movable = input.blocksToMove.filter((block) => !expiredBlockIds.includes(block.id));
  if (movable.length === 0) return { moves: [], stuckBlockIds: [], expiredBlockIds };

  const movingIds = new Set(input.blocksToMove.map((block) => block.id));
  const fixedBlocks = [
    ...input.allBlocks
      .filter((block) => !movingIds.has(block.id))
      .map((block) => ({ startsAt: block.startsAt, endsAt: block.endsAt })),
    ...(input.extraBusy ?? []),
  ];

  const result = placeStudyBlocks({
    semester: input.semester,
    fixedBlocks,
    tasks: movable.map((block) => {
      const minutes = Math.max(Math.round((Date.parse(block.endsAt) - Date.parse(block.startsAt)) / 60000), 1);
      const originalDate = kstDateOf(block.startsAt);
      return {
        id: block.id,
        courseId: block.courseId ?? "",
        title: block.title,
        // 마감 없는 공부는 원래 날짜(이미 지났으면 오늘)에서 며칠 뒤까지 옮길 수 있게 한다.
        dueDate: block.deadlineAt
          ? kstDateOf(block.deadlineAt)
          : addDays(originalDate > today ? originalDate : today, FALLBACK_DUE_DAYS_AFTER_ORIGINAL),
        deadlineAt: block.deadlineAt ?? undefined,
        gradeWeight: 50,
        estimatedMinutes: minutes,
        // 원래 한 덩어리였던 공부는 옮겨도 한 덩어리로 둔다.
        sessionMinutes: minutes,
      };
    }),
    dailyMaxMinutes: input.dailyMaxMinutes,
    sleep: input.sleep,
    now,
  });

  const unplacedIds = new Set(result.unplaced.map((task) => task.taskId));
  const moves: BlockMove[] = [];
  const stuckBlockIds: string[] = [];
  for (const block of movable) {
    // 일부만 옮겨지면 남은 시간이 사라지니, 다 옮길 수 있을 때만 옮기고 아니면 그대로 둔다.
    if (unplacedIds.has(block.id)) {
      stuckBlockIds.push(block.id);
      continue;
    }
    moves.push({ blockId: block.id, placed: result.placed.filter((placed) => placed.taskId === block.id) });
  }
  return { moves, stuckBlockIds, expiredBlockIds };
}

export function planAppointmentRebalance(input: {
  semester: { startDate: string; endDate: string };
  appointment: AppointmentRange;
  allBlocks: { id: string; startsAt: string; endsAt: string }[];
  displaced: RebalanceCandidateBlock[];
  dailyMaxMinutes: number;
  sleep?: SleepSchedule | null;
  now?: string;
}): AppointmentRebalancePlan {
  if (input.displaced.length === 0) return { moves: [], stuckBlockIds: [], expiredBlockIds: [] };
  return planStudyBlockMoves({
    semester: input.semester,
    allBlocks: input.allBlocks,
    blocksToMove: input.displaced,
    extraBusy: [input.appointment],
    dailyMaxMinutes: input.dailyMaxMinutes,
    sleep: input.sleep,
    now: input.now,
  });
}
