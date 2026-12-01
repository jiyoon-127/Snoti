import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildIcsCalendar } from "@/lib/scheduling/ics";
import { loadCalendarExportEvents } from "@/lib/scheduling/calendarExportEvents";
import { CALENDAR_FEED_TOKEN_PATTERN } from "@/lib/supabase/calendarFeed";

export const runtime = "nodejs";

// 구글 캘린더 등에 "URL로 추가"하는 구독 주소 — /api/calendar/feed/<토큰>.ics
// 구글 캘린더 서버는 로그인 없이 이 주소를 주기적으로 가져가므로(proxy.ts에서 세션 검사 제외),
// 주소 안의 토큰으로 누구의 일정인지 찾는다. 토큰이 없거나 바뀌었으면(주소 새로 만들기) 404.
// 다른 캘린더에서 가져온 일정(KLMS·구글 등)은 빼서, 구글 캘린더에 같은 일정이 두 번 보이지 않게 한다.
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const token = file.replace(/\.ics$/, "");
  if (!CALENDAR_FEED_TOKEN_PATTERN.test(token)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const supabase = createAdminClient();
  const { data: owner, error: ownerError } = await supabase
    .from("calendar_feed_tokens")
    .select("user_id")
    .eq("token", token)
    .maybeSingle();
  if (ownerError) return NextResponse.json({ error: "server error" }, { status: 500 });
  if (!owner) return NextResponse.json({ error: "not found" }, { status: 404 });

  let events;
  try {
    events = await loadCalendarExportEvents(supabase, owner.user_id, { includeImported: false });
  } catch {
    return NextResponse.json({ error: "server error" }, { status: 500 });
  }

  return new NextResponse(buildIcsCalendar(events, { calendarName: "Snoti" }), {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // 개인 일정이라 중간 캐시(CDN 등)에 남기지 않는다.
      "Cache-Control": "private, no-store",
    },
  });
}
