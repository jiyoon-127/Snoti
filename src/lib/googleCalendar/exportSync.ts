import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";
import type { IcsEvent } from "@/lib/scheduling/ics";
import { loadCalendarExportEvents } from "@/lib/scheduling/calendarExportEvents";
import { calendarApi, GoogleReconnectError, refreshAccessToken, unsealToken } from "@/lib/googleCalendar/google";

type TypedClient = SupabaseClient<Database>;

// 구글 캘린더로 바로 보내기(0053) — Snoti 일정(가져온 일정 제외, 구독 주소와 같은 목록)을 구글의 'Snoti' 캘린더에 맞춘다.
// 5분마다(focus-start 크론) + 설정의 "지금 반영". 지난번에 보낸 내용(hash)과 비교해 바뀐 것만 구글에 요청한다.
//
// 사용자가 구글에서 직접 고치거나 지운 일정은 존중한다: 고칠 때 구글의 버전표(etag)를 If-Match로 같이 보내서,
// 구글 쪽이 그사이 바뀌었으면(412) 그 일정은 google_edited에 넣고 더 이상 건드리지 않는다.
// 설정의 "다시 Snoti에 맞추기"로 이 목록을 비우면 다음 반영 때 Snoti 내용으로 덮어쓴다.

export type SyncedEvent = { id: string; hash: string; etag: string; end: string };
export type SyncedEvents = Record<string, SyncedEvent>;

export type GoogleEventBody = {
  id: string;
  summary: string;
  description: string;
  start: { date: string } | { dateTime: string; timeZone: string };
  end: { date: string } | { dateTime: string; timeZone: string };
  reminders: { useDefault: false };
};

export type SyncOperation =
  | { kind: "insert"; uid: string; body: GoogleEventBody; hash: string; end: string }
  | { kind: "update"; uid: string; body: GoogleEventBody; hash: string; end: string; etag: string }
  | { kind: "delete"; uid: string; id: string; etag: string }
  | { kind: "forget"; uid: string };

const EVENT_DESCRIPTION = "Snoti에서 보낸 일정이에요. 바꾸려면 Snoti 앱에서 고쳐주세요.";

// 구글 일정 ID는 0-9·a-v 글자만 된다 — UID의 sha256(16진수)은 그 안에 들어간다. 같은 UID면 늘 같은 ID라서,
// 응답이 끊겨 다시 보내도 중복으로 생기지 않는다(409로 알려줌).
export function googleEventId(uid: string): string {
  return createHash("sha256").update(uid).digest("hex");
}

// 시각이 있는 과제 마감은 시작=끝인 0분짜리 일정이다(구독 주소 .ics에선 괜찮다). Google API는 끝이 시작보다
// 늦어야 해서 거절할 수 있어, Google로 보낼 때만 1분짜리로 늘린다(23:59~00:00).
const MIN_GOOGLE_EVENT_MS = 60 * 1000;

export function toGoogleEvent(event: IcsEvent): { body: GoogleEventBody; hash: string; end: string } {
  const timed = (iso: string) => ({ dateTime: new Date(iso).toISOString(), timeZone: "Asia/Seoul" });
  const timedEnd = event.allDay
    ? event.dtend
    : new Date(Math.max(Date.parse(event.dtend), Date.parse(event.dtstart) + MIN_GOOGLE_EVENT_MS)).toISOString();
  const body: GoogleEventBody = {
    id: googleEventId(event.uid),
    summary: event.summary,
    description: EVENT_DESCRIPTION,
    start: event.allDay ? { date: event.dtstart } : timed(event.dtstart),
    end: event.allDay ? { date: event.dtend } : timed(timedEnd),
    // 공부 일정마다 구글 기본 알림이 또 울리지 않게 — 알림은 Snoti가 보낸다.
    reminders: { useDefault: false },
  };
  // 하루 종일 일정의 끝(다음 날 0시, 한국 시간)을 기준으로 "지난 일정"인지 판단한다.
  const end = event.allDay ? `${event.dtend}T00:00:00+09:00` : event.dtend;
  return { body, hash: createHash("sha256").update(JSON.stringify(body)).digest("hex"), end };
}

// 무엇을 구글에 보낼지 정한다(구글 호출 없음 — 테스트용으로 분리).
// - Snoti에 있고 아직 안 보냄 → 추가 / 보냈는데 내용이 바뀜 → 수정 / 구글에서 고친 일정 → 건드리지 않음
// - 보냈는데 Snoti에서 사라짐: 이미 지난 일정이면 기록만 지운다(내보내는 범위(-7일)를 벗어난 것뿐이라 구글엔 남긴다),
//   앞으로의 일정이면 Snoti에서 지운 것이니 구글에서도 지운다.
export function planGoogleSync(
  events: IcsEvent[],
  synced: SyncedEvents,
  googleEdited: Set<string>,
  nowIso: string
): SyncOperation[] {
  const operations: SyncOperation[] = [];
  const wanted = new Set<string>();
  for (const event of events) {
    wanted.add(event.uid);
    if (googleEdited.has(event.uid)) continue;
    const { body, hash, end } = toGoogleEvent(event);
    const previous = synced[event.uid];
    if (!previous) operations.push({ kind: "insert", uid: event.uid, body, hash, end });
    else if (previous.hash !== hash) operations.push({ kind: "update", uid: event.uid, body, hash, end, etag: previous.etag });
  }
  const now = Date.parse(nowIso);
  for (const [uid, previous] of Object.entries(synced)) {
    if (wanted.has(uid)) continue;
    if (Date.parse(previous.end) <= now) operations.push({ kind: "forget", uid });
    else operations.push({ kind: "delete", uid, id: previous.id, etag: previous.etag });
  }
  return operations;
}

type ExportRow = Database["public"]["Tables"]["google_calendar_exports"]["Row"];

const CONCURRENCY = 4;

// 한 사람의 구글 캘린더를 맞춘다. deadlineMs가 지나면 남은 건 다음 차례(5분 뒤)로 미루고 진행분은 저장한다.
export async function syncGoogleCalendarForUser(
  supabase: TypedClient,
  row: ExportRow,
  options: { deadlineMs: number; nowIso?: string }
): Promise<{ applied: number; remaining: number }> {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const synced: SyncedEvents = { ...((row.synced_events as SyncedEvents | null) ?? {}) };
  const edited = new Set<string>((row.google_edited as string[] | null) ?? []);

  const save = async (patch: Partial<ExportRow>) => {
    await supabase
      .from("google_calendar_exports")
      .update({ synced_events: synced as unknown as Json, google_edited: [...edited] as unknown as Json, ...patch })
      .eq("user_id", row.user_id);
  };

  let accessToken: string;
  try {
    accessToken = await refreshAccessToken(unsealToken(row.refresh_token_sealed, row.user_id));
  } catch (error) {
    if (error instanceof GoogleReconnectError) {
      await save({ needs_reconnect: true, last_error: "Google 연결이 끊겼어요. 다시 연결해주세요." });
      return { applied: 0, remaining: 0 };
    }
    throw error;
  }

  const events = await loadCalendarExportEvents(supabase, row.user_id, { includeImported: false });
  // Snoti에서 사라진 일정은 "구글에서 고친 일정" 목록에서도 정리한다.
  const wanted = new Set(events.map((event) => event.uid));
  for (const uid of edited) if (!wanted.has(uid)) edited.delete(uid);

  const operations = planGoogleSync(events, synced, edited, nowIso);
  const path = `calendars/${encodeURIComponent(row.calendar_id)}/events`;
  let applied = 0;
  let rejected = 0;
  // 아래 worker 안에서 바뀌므로 타입을 명시해 둔다(그냥 null로 두면 TS가 늘 null이라고 좁혀 버린다).
  let stopReason = null as string | null;

  async function apply(operation: SyncOperation) {
    if (operation.kind === "forget") {
      delete synced[operation.uid];
      return;
    }
    if (operation.kind === "delete") {
      const { status } = await calendarApi(accessToken, `${path}/${operation.id}`, {
        method: "DELETE",
        ifMatch: operation.etag,
      });
      // 204: 지움 / 412: 구글에서 고친 일정이라 남겨 둠 / 404·410: 이미 없음 — 모두 기록에서 뺀다.
      if ([200, 204, 404, 410, 412].includes(status)) delete synced[operation.uid];
      else throw new GoogleStatusError(status);
      return;
    }

    let result =
      operation.kind === "insert"
        ? await calendarApi<{ etag: string }>(accessToken, path, { method: "POST", body: operation.body })
        : await calendarApi<{ etag: string }>(accessToken, `${path}/${operation.body.id}`, {
            method: "PUT",
            body: operation.body,
            ifMatch: operation.etag,
          });
    if (operation.kind === "insert" && result.status === 409) {
      // 같은 ID가 이미 있음 — 지난번 응답이 끊겼거나 "다시 Snoti에 맞추기"를 누른 경우. Snoti 내용으로 덮어쓴다.
      result = await calendarApi<{ etag: string }>(accessToken, `${path}/${operation.body.id}`, {
        method: "PUT",
        body: operation.body,
      });
    }
    if (result.status === 200 && result.data) {
      synced[operation.uid] = { id: operation.body.id, hash: operation.hash, etag: result.data.etag, end: operation.end };
    } else if (operation.kind === "update" && [404, 410, 412].includes(result.status)) {
      // 사용자가 구글에서 고치거나 지웠다 — 존중하고 더 이상 건드리지 않는다.
      delete synced[operation.uid];
      edited.add(operation.uid);
    } else {
      throw new GoogleStatusError(result.status);
    }
  }

  let next = 0;
  async function worker() {
    while (next < operations.length && stopReason === null) {
      if (Date.now() > options.deadlineMs) {
        stopReason = "deadline";
        return;
      }
      const operation = operations[next++];
      try {
        await apply(operation);
        applied += 1;
      } catch (error) {
        if (error instanceof GoogleStatusError && isPerEventRejection(error.status)) {
          rejected += 1;
          continue;
        }
        stopReason = error instanceof GoogleStatusError && error.status === 401 ? "reconnect" : describe(error);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const remaining = operations.length - applied - rejected;
  if (stopReason === "reconnect") {
    await save({ needs_reconnect: true, last_error: "Google 연결이 끊겼어요. 다시 연결해주세요." });
  } else if (stopReason && stopReason !== "deadline") {
    await save({ last_error: stopReason });
  } else {
    await save({
      last_synced_at: nowIso,
      last_error: rejected > 0 ? `일정 ${rejected}개를 Google에 보내지 못했어요. 다음 반영 때 다시 시도해요.` : null,
      needs_reconnect: false,
    });
  }
  return { applied, remaining };
}

// Google이 일정 하나만 거절한 경우(400 등) — 그 일정만 건너뛰고 나머지는 계속 보낸다.
// 예전엔 이 오류에서 반영 전체가 멈춰서, 그 뒤 순서의 일정들이 영영 Google에 안 들어갔다.
function isPerEventRejection(status: number): boolean {
  return status === 400;
}

class GoogleStatusError extends Error {
  constructor(readonly status: number) {
    super(`Google 요청 실패 (${status})`);
  }
}

function describe(error: unknown): string {
  if (error instanceof GoogleStatusError && error.status === 429) return "Google 요청 한도에 걸렸어요. 잠시 후 다시 반영해요.";
  if (error instanceof GoogleStatusError && error.status === 404) return "Google의 Snoti 캘린더를 찾지 못했어요. 연결을 해제한 뒤 다시 연결해주세요.";
  return "Google에 반영하지 못한 일정이 있어요. 잠시 후 다시 반영해요.";
}

// 5분 크론 — 연결된 모든 사람. 한 번에 다 못 하면 다음 차례에 이어서 한다.
export async function syncAllGoogleCalendars(
  supabase: TypedClient,
  options: { budgetMs: number }
): Promise<{ users: number; applied: number; failed: number }> {
  const deadlineMs = Date.now() + options.budgetMs;
  const { data, error } = await supabase.from("google_calendar_exports").select("*").eq("needs_reconnect", false);
  if (error) throw new Error(error.message);
  let applied = 0;
  let failed = 0;
  for (const row of data ?? []) {
    if (Date.now() > deadlineMs) break;
    try {
      applied += (await syncGoogleCalendarForUser(supabase, row, { deadlineMs })).applied;
    } catch {
      failed += 1;
    }
  }
  return { users: data?.length ?? 0, applied, failed };
}
