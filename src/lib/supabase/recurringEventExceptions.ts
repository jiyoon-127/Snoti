import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { toUiScheduleBlock, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { toDateOnly } from "@/lib/scheduling/format";
import { deleteRoutine } from "@/lib/supabase/routines";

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

export async function restoreRecurringOccurrence(supabase: TypedClient, exceptionId: string): Promise<void> {
  const { error } = await supabase.rpc("restore_recurring_occurrence", { p_exception_id: exceptionId });
  if (error) throw new Error(error.message);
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
