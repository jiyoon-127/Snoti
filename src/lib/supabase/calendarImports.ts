import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { importedEventDeadline, type PendingAssignmentCandidate } from "@/lib/scheduling/syncCalendarImport";

type TypedClient = SupabaseClient<Database>;

export type CalendarImportSummary = {
  id: string;
  label: string;
  sourceUrl: string | null;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
};

// 설정 화면에 "동기화한 캘린더" 목록으로 보여주려고, 로그인한 사용자가 등록해둔 캘린더 가져오기를
// 전부 불러온다 (URL 구독형이든 파일 업로드든 다 포함, 최근 동기화한 순).
export async function loadCalendarImports(supabase: TypedClient): Promise<CalendarImportSummary[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("calendar_imports")
    .select("id, label, source_url, auto_sync_enabled, last_synced_at")
    .eq("user_id", user.id)
    .order("last_synced_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    label: row.label,
    sourceUrl: row.source_url,
    autoSyncEnabled: row.auto_sync_enabled,
    lastSyncedAt: row.last_synced_at,
  }));
}

// 목록에서 캘린더 이름(라벨)을 사용자가 알아보기 쉬운 이름으로 바꿀 때 쓴다 — 파일명이나
// "공개 URL 캘린더" 같은 기본값 대신 "KLMS", "팀플 캘린더" 처럼 직접 정할 수 있게 한다.
export async function renameCalendarImport(
  supabase: TypedClient,
  importId: string,
  label: string
): Promise<void> {
  const { error } = await supabase.from("calendar_imports").update({ label }).eq("id", importId);
  if (error) {
    throw new Error(error.message);
  }
}

// 설정 화면에서 더 이상 필요 없는 캘린더 가져오기를 지울 때 쓴다. schedule_blocks.calendar_import_id가
// on delete cascade라서, 이 캘린더로 가져왔던 일정들도 같이 지워진다.
export async function deleteCalendarImport(supabase: TypedClient, importId: string): Promise<void> {
  const { error } = await supabase.from("calendar_imports").delete().eq("id", importId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function setCalendarAutoSyncEnabled(
  supabase: TypedClient,
  importId: string,
  enabled: boolean
): Promise<void> {
  const { error } = await supabase
    .from("calendar_imports")
    .update({ auto_sync_enabled: enabled })
    .eq("id", importId);

  if (error) {
    throw new Error(error.message);
  }
}

// 가져온 일정 중 "과제로 등록할까요?" 후보 — 동기화할 때 묻는 기준(syncCalendarImport.ts의
// pendingAssignmentCandidates)과 같다: 과목은 알아냈고, 아직 과제와 연결 안 됐고, 기존 과제와 겹친다는
// 표시도 없는 것. 예전엔 "지금 동기화"를 누른 화면에서만 한 번 보여줘서 자동 동기화로 들어온 건 묻지
// 못했다 — 이제 설정 화면에 들어올 때마다 아직 안 지난 후보를 다시 보여준다. "아니에요"라고 답한 건 뺀다.
// 아침 요약(daily-summary)도 같은 기준으로 센다.
export async function loadPendingImportAssignmentOffers(supabase: TypedClient): Promise<PendingAssignmentCandidate[]> {
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("id, course_id, title, external_title, starts_at, ends_at")
    .not("calendar_import_id", "is", null)
    .not("course_id", "is", null)
    .is("assignment_id", null)
    .is("possible_duplicate_of_assignment_id", null)
    .is("assignment_offer_dismissed_at", null)
    .gte("ends_at", new Date().toISOString())
    .order("ends_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    blockId: row.id,
    courseId: row.course_id!,
    title: row.external_title ?? row.title,
    ...importedEventDeadline(row.starts_at, row.ends_at),
  }));
}

// "아니에요" — 과제로는 안 만들고 가져온 일정 그대로 둔다. 다시 묻지 않게 답한 시각을 남긴다.
export async function dismissImportAssignmentOffer(supabase: TypedClient, blockId: string): Promise<void> {
  const { error } = await supabase
    .from("schedule_blocks")
    .update({ assignment_offer_dismissed_at: new Date().toISOString() })
    .eq("id", blockId);
  if (error) throw new Error(error.message);
}
