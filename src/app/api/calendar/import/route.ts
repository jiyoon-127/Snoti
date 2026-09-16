import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { parseIcsCalendar } from "@/lib/scheduling/ics";
import { syncIcsEventsIntoScheduleBlocks } from "@/lib/scheduling/syncCalendarImport";

export const runtime = "nodejs";

const MAX_ICS_CHARS = 2 * 1024 * 1024; // 2MB 상당

type ImportBody = {
  label: string;
  icsText?: string;
  sourceUrl?: string;
};

export async function POST(request: Request) {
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

  const body = (await request.json().catch(() => null)) as ImportBody | null;
  if (!body?.label?.trim() || (!body.icsText && !body.sourceUrl)) {
    return NextResponse.json(
      { error: "가져올 ICS 파일 내용 또는 공개 URL이 필요해요." },
      { status: 400 }
    );
  }

  let icsText = body.icsText ?? null;
  if (!icsText && body.sourceUrl) {
    try {
      const response = await fetch(body.sourceUrl);
      if (!response.ok) {
        throw new Error(`캘린더 URL을 불러오지 못했어요. (${response.status})`);
      }
      icsText = await response.text();
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "캘린더 URL을 불러오지 못했어요." },
        { status: 400 }
      );
    }
  }

  if (!icsText || icsText.length > MAX_ICS_CHARS) {
    return NextResponse.json({ error: "ICS 파일이 비어있거나 너무 커요." }, { status: 400 });
  }

  let events;
  try {
    events = parseIcsCalendar(icsText);
  } catch {
    return NextResponse.json(
      { error: "ICS 파일 형식을 읽지 못했어요. 파일을 다시 확인해주세요." },
      { status: 400 }
    );
  }

  // 1) calendar_imports upsert — 같은 URL(구독형)이거나 같은 라벨(파일 업로드)이면 그 행을 갱신한다.
  const findQuery = supabase.from("calendar_imports").select("id, auto_sync_enabled").eq("user_id", user.id);
  const { data: existingImport, error: findError } = body.sourceUrl
    ? await findQuery.eq("source_url", body.sourceUrl).maybeSingle()
    : await findQuery.eq("label", body.label).is("source_url", null).maybeSingle();

  if (findError) {
    return NextResponse.json({ error: findError.message }, { status: 500 });
  }

  const nowIso = new Date().toISOString();
  let importId: string;
  let autoSyncEnabled = false;

  if (existingImport) {
    importId = existingImport.id;
    autoSyncEnabled = existingImport.auto_sync_enabled;
    const { error: updateImportError } = await supabase
      .from("calendar_imports")
      .update({ label: body.label, last_synced_at: nowIso })
      .eq("id", importId);

    if (updateImportError) {
      return NextResponse.json({ error: updateImportError.message }, { status: 500 });
    }
  } else {
    const { data: insertedImport, error: insertImportError } = await supabase
      .from("calendar_imports")
      .insert({
        user_id: user.id,
        label: body.label,
        source_url: body.sourceUrl ?? null,
        last_synced_at: nowIso,
      })
      .select("id")
      .single();

    if (insertImportError || !insertedImport) {
      return NextResponse.json(
        { error: insertImportError?.message ?? "가져오기 등록에 실패했어요." },
        { status: 500 }
      );
    }
    importId = insertedImport.id;
  }

  // 2) 이 캘린더로 이전에 만들어둔 schedule_blocks를 external_uid 기준으로 갱신/신규삽입/정리한다.
  //    (자동 정기 동기화 cron 라우트와 이 로직을 공유한다 — src/lib/scheduling/syncCalendarImport.ts)
  let result;
  try {
    result = await syncIcsEventsIntoScheduleBlocks(supabase, {
      userId: user.id,
      importId,
      events,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "동기화에 실패했어요." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ...result,
    lastSyncedAt: nowIso,
    importId,
    canAutoSync: Boolean(body.sourceUrl),
    autoSyncEnabled,
  });
}
