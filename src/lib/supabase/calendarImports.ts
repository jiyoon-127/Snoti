import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

export type CalendarImportSummary = {
  id: string;
  label: string;
  sourceUrl: string | null;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
};

// 설정 화면에서 "자동 정기 동기화" 토글을 보여주려고, 로그인한 사용자가 URL로 구독해둔
// 캘린더 가져오기를 불러온다 (파일 업로드는 URL이 없어서 자동 재동기화 대상이 아니다).
export async function loadUrlCalendarImport(
  supabase: TypedClient
): Promise<CalendarImportSummary | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("calendar_imports")
    .select("id, label, source_url, auto_sync_enabled, last_synced_at")
    .eq("user_id", user.id)
    .not("source_url", "is", null)
    .order("last_synced_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) return null;

  return {
    id: data.id,
    label: data.label,
    sourceUrl: data.source_url,
    autoSyncEnabled: data.auto_sync_enabled,
    lastSyncedAt: data.last_synced_at,
  };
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
