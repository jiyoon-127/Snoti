import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { IcsEvent } from "@/lib/scheduling/ics";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

export type SyncResult = {
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  removedCount: number;
};

// calendar_imports 행 하나(importId)에 새로 파싱한 이벤트들을 반영한다: external_uid가 이미 있으면
// 갱신, 없으면 신규 삽입, 이번에 안 보이면(=원본에서 삭제됨) 삭제. 수동 동기화("지금 동기화" 버튼,
// /api/calendar/import)와 자동 정기 동기화(cron, /api/calendar/auto-sync)가 이 로직을 함께 쓴다.
export async function syncIcsEventsIntoScheduleBlocks(
  supabase: TypedClient,
  params: { userId: string; importId: string; events: IcsEvent[] }
): Promise<SyncResult> {
  const { userId, importId, events } = params;

  const { data: existingBlocks, error: existingBlocksError } = await supabase
    .from("schedule_blocks")
    .select("id, external_uid")
    .eq("user_id", userId)
    .eq("calendar_import_id", importId);

  if (existingBlocksError) {
    throw new Error(existingBlocksError.message);
  }

  const existingIdByUid = new Map(
    (existingBlocks ?? [])
      .filter((row): row is typeof row & { external_uid: string } => row.external_uid !== null)
      .map((row) => [row.external_uid, row.id])
  );

  const seenUids = new Set<string>();
  const toInsert: ScheduleBlockInsert[] = [];
  let updatedCount = 0;

  for (const event of events) {
    seenUids.add(event.uid);
    const existingId = existingIdByUid.get(event.uid);

    if (existingId) {
      const { error: updateBlockError } = await supabase
        .from("schedule_blocks")
        .update({ title: event.summary, starts_at: event.dtstart, ends_at: event.dtend })
        .eq("id", existingId);

      if (updateBlockError) {
        throw new Error(updateBlockError.message);
      }
      updatedCount += 1;
    } else {
      toInsert.push({
        user_id: userId,
        title: event.summary,
        tone: "personal",
        starts_at: event.dtstart,
        ends_at: event.dtend,
        is_ai_placed: false,
        calendar_import_id: importId,
        external_uid: event.uid,
      });
    }
  }

  if (toInsert.length > 0) {
    const { error: insertBlocksError } = await supabase.from("schedule_blocks").insert(toInsert);
    if (insertBlocksError) {
      throw new Error(insertBlocksError.message);
    }
  }

  const staleIds = (existingBlocks ?? [])
    .filter((row) => row.external_uid && !seenUids.has(row.external_uid))
    .map((row) => row.id);

  if (staleIds.length > 0) {
    const { error: deleteError } = await supabase.from("schedule_blocks").delete().in("id", staleIds);
    if (deleteError) {
      throw new Error(deleteError.message);
    }
  }

  return {
    importedCount: events.length,
    createdCount: toInsert.length,
    updatedCount,
    removedCount: staleIds.length,
  };
}
