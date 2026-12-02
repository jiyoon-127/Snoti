import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { calendarApi, refreshAccessToken, revokeToken, unsealToken } from "@/lib/googleCalendar/google";

// Google 캘린더 연결 해제 — 설정의 "연결 해제"와 계정 삭제가 같이 쓴다.
// Snoti가 만든 'Snoti' 캘린더를 구글에서 지우고, 구글 권한도 돌려준 뒤 연결 정보를 지운다.
// 구글 쪽이 이미 끊겼어도 Snoti의 연결 정보는 지운다. 연결돼 있지 않으면 아무것도 안 한다.
export async function disconnectGoogleCalendar(admin: SupabaseClient<Database>, userId: string): Promise<void> {
  const { data: row } = await admin
    .from("google_calendar_exports")
    .select("refresh_token_sealed, calendar_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!row) return;

  try {
    const refreshToken = unsealToken(row.refresh_token_sealed, userId);
    const accessToken = await refreshAccessToken(refreshToken);
    await calendarApi(accessToken, `calendars/${encodeURIComponent(row.calendar_id)}`, { method: "DELETE" });
    await revokeToken(refreshToken);
  } catch {
    // 무시
  }
  await admin.from("google_calendar_exports").delete().eq("user_id", userId);
}
