import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildIcsCalendar } from "@/lib/scheduling/ics";
import { loadCalendarExportEvents } from "@/lib/scheduling/calendarExportEvents";

export const runtime = "nodejs";

export async function GET() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요." },
      { status: 401 }
    );
  }

  let events;
  try {
    events = await loadCalendarExportEvents(supabase, user.id, { includeImported: true });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }

  const ics = buildIcsCalendar(events);

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="snoti.ics"',
    },
  });
}
