import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { toDateOnly } from "@/lib/scheduling/format";
import { deleteRoutine } from "@/lib/supabase/routines";

type TypedClient = SupabaseClient<Database>;
type RecurringSeries = { kind: "routine" | "class"; id: string };

export function recurringSeriesForBlock(block: UiScheduleBlock): RecurringSeries | null {
  if (block.calendarImportId) return null;
  if (block.tone === "routine" && block.routineId) return { kind: "routine", id: block.routineId };
  if (block.tone === "class" && block.courseId) return { kind: "class", id: block.courseId };
  return null;
}

export async function deleteRecurringOccurrence(supabase: TypedClient, block: UiScheduleBlock): Promise<void> {
  const series = recurringSeriesForBlock(block);
  if (!series) throw new Error("반복 일정을 찾을 수 없어요.");
  const column = series.kind === "routine" ? "routine_id" : "course_id";
  const exception: Database["public"]["Tables"]["recurring_event_exceptions"]["Insert"] = {
    occurrence_date: toDateOnly(block.startsAt),
    ...(series.kind === "routine" ? { routine_id: series.id } : { course_id: series.id }),
  };
  // The DB trigger atomically removes materialized occurrences and prevents their
  // regeneration. Ignore duplicates so network retries and repeated clicks succeed.
  const { error } = await supabase.from("recurring_event_exceptions").upsert(
    exception,
    { onConflict: `${column},occurrence_date`, ignoreDuplicates: true }
  );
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
