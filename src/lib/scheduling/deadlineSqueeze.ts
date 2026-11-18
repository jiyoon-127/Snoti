// 마감이 임박한 새 공부를 넣을 빈 시간이 모자랄 때, 마감이 더 늦은(또는 마감이 없는) 아직 안 한
// 공부를 뒤로 미루고 그 자리에 넣는 계산. 미룰 공부는 각자 자기 마감 전 빈 시간으로 옮기고, 옮길 곳이
// 없는 공부는 미루지 않는다(그 자리는 그대로 둔다). 실제로 미룰지는 사용자가 확인 화면에서 고른다.
// Supabase 호출이 없는 순수 함수라 DB 없이 테스트할 수 있다.

import {
  BUFFER_MINUTES,
  placeStudyBlocks,
  type PlacedBlock,
  type PlacementTask,
  type SleepSchedule,
} from "./placeStudyBlocks";
import { planStudyBlockMoves, type BlockMove, type RebalanceCandidateBlock } from "./appointmentRebalance";

const BUFFER_MS = BUFFER_MINUTES * 60 * 1000;

export type DeadlineSqueezePlan = {
  placed: PlacedBlock[];
  unplacedMinutes: number;
  moves: BlockMove[];
};

// 새 공부와 쉬는 시간(BUFFER_MINUTES) 안으로 겹치는 공부는 비켜줘야 한다 — 배치 규칙과 같다.
function tooClose(block: { startsAt: string; endsAt: string }, placed: { startsAt: string; endsAt: string }): boolean {
  return (
    Date.parse(block.startsAt) < Date.parse(placed.endsAt) + BUFFER_MS &&
    Date.parse(placed.startsAt) - BUFFER_MS < Date.parse(block.endsAt)
  );
}

export function planDeadlineSqueeze(input: {
  semester: { startDate: string; endDate: string };
  // 사용자의 모든 일정. 공부 블록은 연결된 과제 마감(deadlineAt)이 채워져 있어야 한다.
  allBlocks: RebalanceCandidateBlock[];
  // 미루면 안 되는 일정(예: 마감을 모르는 시험 공부)
  protectedIds?: Set<string>;
  task: PlacementTask & { deadlineAt: string };
  dailyMaxMinutes: number;
  todayFatigueScore?: number | null;
  sleep?: SleepSchedule | null;
  now: string;
}): DeadlineSqueezePlan | null {
  const deadline = Date.parse(input.task.deadlineAt);
  const now = Date.parse(input.now);
  let bumpable = input.allBlocks.filter(
    (block) =>
      block.tone === "study" &&
      block.status === "scheduled" &&
      !block.isLocked &&
      !input.protectedIds?.has(block.id) &&
      Date.parse(block.startsAt) > now &&
      Date.parse(block.startsAt) < deadline &&
      (!block.deadlineAt || Date.parse(block.deadlineAt) > deadline)
  );

  // 옮길 곳이 없는 공부가 나오면 그 공부는 미루기 후보에서 빼고 다시 계산한다 (매번 하나 이상 빠지므로 끝난다).
  while (bumpable.length > 0) {
    const bumpIds = new Set(bumpable.map((block) => block.id));
    const result = placeStudyBlocks({
      semester: input.semester,
      fixedBlocks: input.allBlocks
        .filter((block) => !bumpIds.has(block.id))
        .map((block) => ({ startsAt: block.startsAt, endsAt: block.endsAt, tone: block.tone })),
      tasks: [input.task],
      dailyMaxMinutes: input.dailyMaxMinutes,
      todayFatigueScore: input.todayFatigueScore,
      sleep: input.sleep,
      now: input.now,
    });
    const displaced = bumpable.filter((block) => result.placed.some((placed) => tooClose(block, placed)));
    if (displaced.length === 0) return null;

    const plan = planStudyBlockMoves({
      semester: input.semester,
      allBlocks: input.allBlocks,
      blocksToMove: displaced,
      extraBusy: result.placed.map((placed) => ({ startsAt: placed.startsAt, endsAt: placed.endsAt })),
      dailyMaxMinutes: input.dailyMaxMinutes,
      sleep: input.sleep,
      now: input.now,
    });
    const cannotMove = new Set([...plan.stuckBlockIds, ...plan.expiredBlockIds]);
    if (cannotMove.size === 0) {
      return {
        placed: result.placed,
        unplacedMinutes: result.unplaced.reduce((sum, task) => sum + task.remainingMinutes, 0),
        moves: plan.moves,
      };
    }
    bumpable = bumpable.filter((block) => !cannotMove.has(block.id));
  }
  return null;
}
