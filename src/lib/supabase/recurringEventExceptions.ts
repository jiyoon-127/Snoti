import { refreshGoogle } from "@/lib/google-calendar/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { toUiScheduleBlock, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { toDateOnly } from "@/lib/scheduling/format";
import { deleteRoutine } from "@/lib/supabase/routines";
import { findDisplacedStudyBlocks, planStudyBlockMoves } from "@/lib/scheduling/appointmentRebalance";
import {
  applyMovesInPlace,
  attachAssignmentDeadlines,
  loadMoveContext,
  toMovePreview,
  type StudyBlockMove,
} from "@/lib/supabase/studyBlockMoves";

type TypedClient = SupabaseClient<Database>;
type RecurringSeries = { kind: "routine" | "class"; id: string };

export type DeletedRecurringOccurrence = { id: string; blocks: UiScheduleBlock[] };

export function recurringSeriesForBlock(block: UiScheduleBlock): RecurringSeries | null {
  if (block.calendarImportId) return null;
  if (block.tone === "routine" && block.routineId) return { kind: "routine", id: block.routineId };
  if (block.tone === "class" && block.courseId) return { kind: "class", id: block.courseId };
  return null;
}

export async function deleteRecurringOccurrence(supabase: TypedClient, block: UiScheduleBlock): Promise<DeletedRecurringOccurrence> {
  const series = recurringSeriesForBlock(block);
  if (!series) throw new Error("반복 일정을 찾을 수 없어요.");
  const { data, error } = await supabase.rpc("cancel_recurring_occurrence", {
    p_occurrence_date: toDateOnly(block.startsAt),
    p_routine_id: series.kind === "routine" ? series.id : null,
    p_course_id: series.kind === "class" ? series.id : null,
  });
  if (error) throw new Error(error.message);
  const snapshot = data as unknown as {
    id: string; blocks: Database["public"]["Tables"]["schedule_blocks"]["Row"][];
  };
  return {
    id: snapshot.id,
    blocks: snapshot.blocks.map((row) => toUiScheduleBlock({
      ...row, courses: block.courseName ? { name: block.courseName } : null, duplicate_assignment: null,
    })),
  };
}

// 되돌리려는 시간에 다른 일정이 있어서 멈췄을 때(0048/0049의 23P01). 화면은 이 경우에만 "겹친 공부를
// 옮기고 되돌릴까요?"를 묻고, 다른 오류는 그대로 보여준다.
export class RestoreConflictError extends Error {}

export async function restoreRecurringOccurrence(
  supabase: TypedClient,
  exceptionId: string,
  options: { allowOverlap?: boolean } = {}
): Promise<void> {
  const { error } = await supabase.rpc(
    "restore_recurring_occurrence",
    options.allowOverlap ? { p_exception_id: exceptionId, p_allow_overlap: true } : { p_exception_id: exceptionId }
  );
  if (!error) return;
  if (error.code === "23P01") throw new RestoreConflictError(error.message);
  throw new Error(error.message);
}

export type RestoreOverlapPlan = {
  // 되돌릴 시간과 겹쳐서 다른 빈 시간으로 옮길 공부
  moves: StudyBlockMove[];
  // 겹친 채로 남는 일정 — 약속·수업처럼 정해진 일정, 고정한 공부, 옮길 자리가 없는 공부
  staying: UiScheduleBlock[];
};

// 되돌릴 일정(삭제 당시 스냅샷)과 겹치는 일정을 찾아, 공부는 어디로 옮길지 미리 계산한다(DB에 쓰지 않음).
// 약속을 넣기 전에 겹친 공부를 옮기는 것과 같은 계산을 쓴다 — 되돌릴 시간은 "찬 시간"으로 둔다.
export async function previewRestoreOverlap(
  supabase: TypedClient,
  restoring: UiScheduleBlock[]
): Promise<RestoreOverlapPlan> {
  await refreshGoogle();
  const context = await loadMoveContext(supabase);
  const ranges = restoring.map((block) => ({ startsAt: block.startsAt, endsAt: block.endsAt }));
  // 길이가 0인 마감 표시는 시간을 차지하지 않으니 "겹친 일정"으로 보여주지 않는다(캘린더 겹침 알림과 같은 기준).
  const overlapping = context.blocks.filter((block) =>
    Date.parse(block.endsAt) > Date.parse(block.startsAt) &&
    ranges.some((range) => Date.parse(block.startsAt) < Date.parse(range.endsAt) && Date.parse(range.startsAt) < Date.parse(block.endsAt))
  );
  const movable = await attachAssignmentDeadlines(
    supabase,
    ranges.flatMap((range) => findDisplacedStudyBlocks(context.blocks, range, context.now))
      .filter((block, index, all) => all.findIndex((other) => other.id === block.id) === index)
  );
  const plan =
    movable.length > 0
      ? planStudyBlockMoves({
          semester: context.semester,
          allBlocks: context.blocks,
          blocksToMove: movable,
          extraBusy: ranges,
          dailyMaxMinutes: context.dailyMaxMinutes,
          sleep: context.sleep,
          now: context.now,
        })
      : { moves: [], stuckBlockIds: [], expiredBlockIds: [] };
  const { moves } = toMovePreview(plan, movable);
  const movingIds = new Set(moves.map((move) => move.block.id));
  const staying = overlapping
    .filter((block) => !movingIds.has(block.id))
    .map((block) => ({
      id: block.id,
      title: block.title,
      tone: block.tone as UiScheduleBlock["tone"],
      status: block.status as UiScheduleBlock["status"],
      startsAt: block.startsAt,
      endsAt: block.endsAt,
      courseId: block.courseId,
      courseName: block.courseName,
      isAiPlaced: false,
    }));
  return { moves, staying };
}

// "되돌리고 공부 옮기기" — 겹쳐도 되돌린 다음, 미리 계산한 대로 겹친 공부를 옮긴다.
export async function restoreWithOverlap(
  supabase: TypedClient,
  exceptionId: string,
  plan: RestoreOverlapPlan
): Promise<void> {
  await restoreRecurringOccurrence(supabase, exceptionId, { allowOverlap: true });
  if (plan.moves.length > 0) await applyMovesInPlace(supabase, plan.moves);
}

export async function deleteRecurringSeries(supabase: TypedClient, block: UiScheduleBlock): Promise<void> {
  const series = recurringSeriesForBlock(block);
  if (!series) throw new Error("반복 일정을 찾을 수 없어요.");
  if (series.kind === "routine") {
    await deleteRoutine(supabase, series.id);
  } else {
    const { error } = await supabase.rpc("delete_course_recurring_schedule", { p_course_id: series.id });
    if (error) throw new Error(error.message);
  }
}
