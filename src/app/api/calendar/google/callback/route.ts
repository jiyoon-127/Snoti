import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CALLBACK_PATH,
  calendarApi,
  createSnotiCalendar,
  exchangeCode,
  GOOGLE_CALENDAR_SCOPE,
  GOOGLE_STATE_COOKIE,
  isGoogleCalendarConfigured,
  sealToken,
} from "@/lib/googleCalendar/google";
import { syncGoogleCalendarForUser } from "@/lib/googleCalendar/exportSync";
import { CALENDAR_CONNECT_ROUTE } from "@/lib/routes";

export const runtime = "nodejs";
export const maxDuration = 60;

// 구글 동의 화면에서 돌아오는 곳 — 토큰을 받아 암호화해 저장하고, 구글에 'Snoti' 캘린더를 만든(또는 다시 쓴) 뒤
// 바로 한 번 반영하고 설정 화면으로 돌려보낸다.
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const back = (result: "connected" | "denied" | "error") => {
    const response = NextResponse.redirect(`${origin}${CALENDAR_CONNECT_ROUTE}?google=${result}#google-calendar`);
    response.cookies.delete({ name: GOOGLE_STATE_COOKIE, path: "/api/calendar/google" });
    return response;
  };
  if (!isGoogleCalendarConfigured()) return back("error");

  const params = request.nextUrl.searchParams;
  const state = request.cookies.get(GOOGLE_STATE_COOKIE)?.value;
  if (!state || params.get("state") !== state) return back("error");
  const code = params.get("code");
  if (!code) return back("denied"); // 사용자가 동의 화면에서 취소

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);

  try {
    const tokens = await exchangeCode(code, `${origin}${CALLBACK_PATH}`);
    // 동의 화면에서 권한 체크를 풀고 넘어온 경우
    if (!tokens.refresh_token || !tokens.scope?.split(" ").includes(GOOGLE_CALENDAR_SCOPE)) return back("denied");

    const admin = createAdminClient();
    const { data: previous } = await admin
      .from("google_calendar_exports")
      .select("calendar_id, synced_events, google_edited")
      .eq("user_id", user.id)
      .maybeSingle();

    // 다시 연결하는 경우: 예전에 만든 'Snoti' 캘린더가 아직 있으면 그대로 쓴다(일정이 두 벌 생기지 않게).
    let calendarId: string | null = null;
    if (previous) {
      const { status } = await calendarApi(tokens.access_token, `calendars/${encodeURIComponent(previous.calendar_id)}`);
      if (status === 200) calendarId = previous.calendar_id;
    }
    const reused = calendarId !== null;
    calendarId ??= await createSnotiCalendar(tokens.access_token);

    const row = {
      user_id: user.id,
      refresh_token_sealed: sealToken(tokens.refresh_token, user.id),
      calendar_id: calendarId,
      synced_events: reused ? previous!.synced_events : {},
      google_edited: reused ? previous!.google_edited : [],
      needs_reconnect: false,
      last_error: null,
    };
    const { data: saved, error } = await admin.from("google_calendar_exports").upsert(row).select("*").single();
    if (error || !saved) throw new Error(error?.message);

    // 처음 한 번 바로 반영 — 일정이 많아 다 못 넣으면 나머지는 5분 크론이 이어서 넣는다.
    await syncGoogleCalendarForUser(admin, saved, { deadlineMs: Date.now() + 40_000 }).catch(() => {});
    return back("connected");
  } catch {
    return back("error");
  }
}
