import { refreshGoogle } from "@/lib/google-calendar/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { planStudyBlockMoves } from "@/lib/scheduling/appointmentRebalance";
import {
  applyMovesAsNewBlocks,
  attachAssignmentDeadlines,
  loadMoveContext,
  toMovePreview,
  type MovableStudyBlock,
  type StudyBlockMovePreview,
} from "@/lib/supabase/studyBlockMoves";

type TypedClient = SupabaseClient<Database>;

// 못 한 공부 다시 배치 (기획안 5-e "완료하지 못한 일정은 남은 시간과 마감일을 기준으로 다시 배치").
// 집중 모드에서 "미완료"를 누르면 바로 다시 배치되지만, 아예 안 열고 시간이 지나가 버린 공부는
// "예정" 상태로 남아 그 시간만큼 공부가 사라졌다. 홈에서 이런 공부를 모아 보여주고 한 번에 다시 배치한다.

// 너무 오래된 건 이미 의미가 없으니 최근 일주일 것만 본다.
const MISSED_LOOKBACK_DAYS = 7;

export function isMissedStudyBlock(block: MovableStudyBlock, now: string): boolean {
  const end = Date.parse(block.endsAt);
  return (
    block.tone === "study" &&
    block.status === "scheduled" &&
    end <= Date.parse(now) &&
    end > Date.parse(now) - MISSED_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
  );
}

export interface MissedStudySummary {
  id: string;
  title: string;
  courseName: string | null;
  startsAt: string;
  endsAt: string;
}

type LinkedAssignment = { due_date: string | null; due_time: string | null; is_completed: boolean };

// 연결된 과제를 이미 완료했거나 마감이 지났으면 "다시 배치할까요?"라고 물을 이유가 없다 — 스노티를 안
// 켜고 따로 공부했을 가능성이 크고, 어차피 마감 전으로 옮길 수도 없다. 이런 공부는 카드에서 뺀다
// (기록이 필요하면 일정 상세에서 "완료"로 표시할 수 있다).
export function isStillActionableMissed(assignment: LinkedAssignment | null, now: string): boolean {
  if (!assignment) return true;
  if (assignment.is_completed) return false;
  if (!assignment.due_date) return true;
  const deadline = `${assignment.due_date}T${(assignment.due_time ?? "23:59").slice(0, 5)}:00+09:00`;
  return Date.parse(deadline) > Date.parse(now);
}

// 홈 카드에 "어떤 과목의 어떤 공부"를 못 했는지 보여주려고 개수 대신 목록을 가져온다(오래된 것부터).
export async function loadMissedStudyBlocks(supabase: TypedClient): Promise<MissedStudySummary[]> {
  const now = new Date();
  const since = new Date(now.getTime() - MISSED_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("id, title, starts_at, ends_at, courses(name), assignment:assignments!schedule_blocks_assignment_id_fkey(due_date, due_time, is_completed)")
    .eq("tone", "study")
    .eq("status", "scheduled")
    .lte("ends_at", now.toISOString())
    .gt("ends_at", since.toISOString())
    .order("starts_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((row) =>
      isStillActionableMissed(row.assignment as unknown as LinkedAssignment | null, now.toISOString())
    )
    .map((row) => ({
      id: row.id,
      title: row.title,
      courseName: (row.courses as { name: string } | null)?.name ?? null,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
    }));
}

export async function previewMissedRebalance(supabase: TypedClient): Promise<StudyBlockMovePreview> {
  await refreshGoogle();
  const [context, actionable] = await Promise.all([loadMoveContext(supabase), loadMissedStudyBlocks(supabase)]);
  // 홈 카드에 보인 것과 같은 일정만 다룬다(완료한 과제·마감 지난 과제의 공부는 제외).
  const actionableIds = new Set(actionable.map((block) => block.id));
  const missed = await attachAssignmentDeadlines(
    supabase,
    context.blocks.filter((block) => isMissedStudyBlock(block, context.now) && actionableIds.has(block.id))
  );
  if (missed.length === 0) return { moves: [], stuck: [], expired: [] };

  const plan = planStudyBlockMoves({
    semester: context.semester,
    allBlocks: context.blocks,
    blocksToMove: missed,
    dailyMaxMinutes: context.dailyMaxMinutes,
    sleep: context.sleep,
    now: context.now,
  });
  return toMovePreview(plan, missed);
}

// 못 한 공부를 "미완료"로 표시한다 — 다시 배치했든, 그냥 두기로 했든 홈 카드에 다시 뜨지 않게.
export async function markMissedAsIncomplete(supabase: TypedClient, blockIds: string[]): Promise<void> {
  if (blockIds.length === 0) return;
  const { error } = await supabase
    .from("schedule_blocks")
    .update({ status: "incomplete" })
    .in("id", blockIds)
    .eq("status", "scheduled");
  if (error) throw new Error(error.message);
}

// 다시 배치: 새 시간에 공부를 만들고, 원래 것은(옮기지 못한 것까지) 모두 미완료로 남긴다.
export async function confirmMissedRebalance(supabase: TypedClient, preview: StudyBlockMovePreview): Promise<void> {
  await applyMovesAsNewBlocks(supabase, preview.moves);
  await markMissedAsIncomplete(
    supabase,
    [...preview.moves.map((move) => move.block), ...preview.stuck, ...preview.expired].map((block) => block.id)
  );
}

// 그냥 두기: 카드에 보인 못 한 공부만 미완료로 표시한다(카드에서 뺀 완료·마감 지난 과제의 공부는 건드리지 않는다).
export async function dismissMissedStudyBlocks(supabase: TypedClient, blockIds: string[]): Promise<void> {
  await markMissedAsIncomplete(supabase, blockIds);
}
