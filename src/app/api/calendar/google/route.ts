import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  calendarApi,
  isGoogleCalendarConfigured,
  refreshAccessToken,
  revokeToken,
  unsealToken,
} from "@/lib/googleCalendar/google";
import { syncGoogleCalendarForUser } from "@/lib/googleCalendar/exportSync";

export const runtime = "nodejs";
export const maxDuration = 60;

// 설정의 "Google 캘린더에 바로 보내기" — 연결 상태 보기(GET)와 지금 반영·다시 맞추기·연결 해제(POST).
// 연결 정보 표(google_calendar_exports)는 토큰이 들어 있어 앱에서 직접 못 읽으므로, 여기서 필요한 것만 알려준다.
async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export async function GET() {
  if (!isGoogleCalendarConfigured()) return NextResponse.json({ enabled: false });
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });

  const { data } = await createAdminClient()
    .from("google_calendar_exports")
    .select("needs_reconnect, last_synced_at, last_error, google_edited")
    .eq("user_id", userId)
    .maybeSingle();
  return NextResponse.json({
    enabled: true,
    connected: data !== null,
    needsReconnect: data?.needs_reconnect ?? false,
    lastSyncedAt: data?.last_synced_at ?? null,
    lastError: data?.last_error ?? null,
    editedCount: Array.isArray(data?.google_edited) ? data.google_edited.length : 0,
  });
}

export async function POST(request: Request) {
  if (!isGoogleCalendarConfigured()) return NextResponse.json({ error: "기능이 꺼져 있어요." }, { status: 503 });
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  const action = body?.action;
  if (action !== "sync" && action !== "resync" && action !== "disconnect") {
    return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: row } = await admin.from("google_calendar_exports").select("*").eq("user_id", userId).maybeSingle();
  if (!row) return NextResponse.json({ error: "Google 캘린더가 연결돼 있지 않아요." }, { status: 404 });

  if (action === "disconnect") {
    // Snoti가 만든 'Snoti' 캘린더를 구글에서 지우고, 구글 권한도 돌려준 뒤 연결 정보를 지운다.
    // 구글 쪽이 이미 끊겼어도 Snoti의 연결 정보는 지운다.
    try {
      const refreshToken = unsealToken(row.refresh_token_sealed, userId);
      const accessToken = await refreshAccessToken(refreshToken);
      await calendarApi(accessToken, `calendars/${encodeURIComponent(row.calendar_id)}`, { method: "DELETE" });
      await revokeToken(refreshToken);
    } catch {
      // 무시
    }
    await admin.from("google_calendar_exports").delete().eq("user_id", userId);
    return NextResponse.json({ ok: true });
  }

  // resync: 구글에서 직접 고친 일정도 다시 Snoti 내용으로 맞춘다.
  const target = action === "resync" ? { ...row, google_edited: [] } : row;
  try {
    const result = await syncGoogleCalendarForUser(admin, target, { deadlineMs: Date.now() + 45_000 });
    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ error: "Google에 반영하지 못했어요. 잠시 후 다시 시도해주세요." }, { status: 502 });
  }
}
