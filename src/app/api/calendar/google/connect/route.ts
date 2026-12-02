import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CALENDAR_CONNECT_ROUTE } from "@/lib/routes";
import { CALLBACK_PATH, GOOGLE_STATE_COOKIE, googleAuthUrl, isGoogleCalendarConfigured } from "@/lib/googleCalendar/google";

export const runtime = "nodejs";

// 설정의 "Google 캘린더 연결하기" — 구글 동의 화면으로 보낸다. 돌아올 때(callback) 같은 사람이 시작한 요청인지
// 확인하려고 무작위 값(state)을 쿠키에 잠깐 넣어 둔다.
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  if (!isGoogleCalendarConfigured()) return NextResponse.redirect(`${origin}${CALENDAR_CONNECT_ROUTE}`);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);

  const state = randomBytes(24).toString("base64url");
  const response = NextResponse.redirect(googleAuthUrl(`${origin}${CALLBACK_PATH}`, state));
  response.cookies.set(GOOGLE_STATE_COOKIE, state, {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/api/calendar/google",
    maxAge: 10 * 60,
  });
  return response;
}
