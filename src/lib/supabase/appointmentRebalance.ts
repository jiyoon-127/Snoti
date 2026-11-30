import { refreshGoogle } from "@/lib/google-calendar/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import {
  findDisplacedStudyBlocks,
  planAppointmentRebalance,
  type AppointmentRange,
} from "@/lib/scheduling/appointmentRebalance";
import { confirmAppointment, type QuickTaskDraft } from "@/lib/supabase/quickTasks";
import {
  applyMovesInPlace,
  attachAssignmentDeadlines,
  loadMoveContext,
  toMovePreview,
  type MovableStudyBlock,
  type StudyBlockMovePreview,
} from "@/lib/supabase/studyBlockMoves";

type TypedClient = SupabaseClient<Database>;

export type AppointmentMoveBlock = MovableStudyBlock;

// 약속에서는 "마감이 지나서 못 옮김"도 결국 원래 자리에 그대로 두는 것이라 stuck에 합쳐서 보여준다.
export type AppointmentRebalancePreview = Omit<StudyBlockMovePreview, "expired">;

// 약속 시간과 겹치는 공부를 찾아서 "어디로 옮길지"만 계산한다 (DB에 쓰지 않음).
export async function previewAppointmentRebalance(
  supabase: TypedClient,
  appointment: AppointmentRange
): Promise<AppointmentRebalancePreview> {
  await refreshGoogle();
  const context = await loadMoveContext(supabase);
  const displaced = await attachAssignmentDeadlines(
    supabase,
    findDisplacedStudyBlocks(context.blocks, appointment, context.now)
  );
  if (displaced.length === 0) return { moves: [], stuck: [] };

  const plan = planAppointmentRebalance({
    semester: context.semester,
    appointment,
    allBlocks: context.blocks,
    displaced,
    dailyMaxMinutes: context.dailyMaxMinutes,
    sleep: context.sleep,
    now: context.now,
  });
  const preview = toMovePreview(plan, displaced);
  return { moves: preview.moves, stuck: [...preview.stuck, ...preview.expired] };
}

// 약속을 저장하고, 미리보기에서 계산한 대로 겹치던 공부를 옮긴다.
export async function confirmAppointmentWithRebalance(
  supabase: TypedClient,
  draft: QuickTaskDraft,
  preview: AppointmentRebalancePreview | null
): Promise<void> {
  await confirmAppointment(supabase, draft);
  if (!preview || preview.moves.length === 0) return;
  await applyMovesInPlace(supabase, preview.moves);
}
