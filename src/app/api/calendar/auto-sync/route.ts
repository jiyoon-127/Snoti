import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseIcsCalendar } from "@/lib/scheduling/ics";
import { syncIcsEventsIntoScheduleBlocks } from "@/lib/scheduling/syncCalendarImport";

export const runtime = "nodejs";

// Vercel Cron(vercel.json에 등록, 하루 한 번 호출)이 부르는 전용 라우트 — 설정에서 "자동 정기
// 동기화"를 켠(auto_sync_enabled = true) URL 구독형 캘린더만 대상으로 다시 가져온다.
// 옵트인 원칙: 이 라우트가 있어도, 아무도 토글을 켜지 않으면 아무 캘린더도 건드리지 않는다.
// Vercel Cron은 GET으로 호출하므로 GET을 기본으로 두고, 다른 스케줄러(Supabase pg_cron 등)를
// 위해 POST도 같이 열어둔다.
const CRON_SECRET = process.env.CRON_SECRET;

async function runAutoSync(request: Request): Promise<Response> {
  if (CRON_SECRET) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const supabase = createAdminClient();

  const { data: imports, error } = await supabase
    .from("calendar_imports")
    .select("id, user_id, source_url")
    .eq("auto_sync_enabled", true)
    .not("source_url", "is", null);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let succeeded = 0;
  const failures: { importId: string; error: string }[] = [];

  for (const row of imports ?? []) {
    if (!row.source_url) continue;
    try {
      const response = await fetch(row.source_url);
      if (!response.ok) {
        throw new Error(`캘린더 URL을 불러오지 못했어요. (${response.status})`);
      }
      const icsText = await response.text();
      const events = parseIcsCalendar(icsText);

      await syncIcsEventsIntoScheduleBlocks(supabase, {
        userId: row.user_id,
        importId: row.id,
        events,
      });

      const { error: touchError } = await supabase
        .from("calendar_imports")
        .update({ last_synced_at: new Date().toISOString() })
        .eq("id", row.id);
      if (touchError) throw new Error(touchError.message);

      succeeded += 1;
    } catch (syncError) {
      // 캘린더 하나가 실패해도(URL 만료 등) 다른 사용자 것까지 멈추지 않는다.
      failures.push({
        importId: row.id,
        error: syncError instanceof Error ? syncError.message : "동기화 실패",
      });
    }
  }

  return NextResponse.json({
    checked: imports?.length ?? 0,
    succeeded,
    failures,
  });
}

export async function GET(request: Request) {
  return runAutoSync(request);
}

export async function POST(request: Request) {
  return runAutoSync(request);
}
