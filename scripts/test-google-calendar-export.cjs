/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// 구글 캘린더로 바로 보내기(0053) 테스트 — 진짜 구글 대신 가짜 구글(fetch 흉내)로 확인한다.
//   node --test scripts/test-google-calendar-export.cjs
const fs = require("node:fs");
const ts = require("typescript");
const Module = require("node:module");
const path = require("node:path");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  return resolveFilename.call(this, request.startsWith("@/") ? path.join(__dirname, "../src", request.slice(2)) : request, parent, ...rest);
};
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const test = require("node:test");
const assert = require("node:assert/strict");

// Snoti 일정 목록(loadCalendarExportEvents)은 테스트에서 정해 준다.
let snotiEvents = [];
const exportEventsPath = require.resolve("../src/lib/scheduling/calendarExportEvents.ts");
require.cache[exportEventsPath] = {
  id: exportEventsPath,
  filename: exportEventsPath,
  loaded: true,
  exports: { loadCalendarExportEvents: async () => snotiEvents },
};

process.env.GOOGLE_CALENDAR_CLIENT_ID = "client";
process.env.GOOGLE_CALENDAR_CLIENT_SECRET = "secret";
process.env.GOOGLE_CALENDAR_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");

const { sealToken, unsealToken } = require("../src/lib/googleCalendar/google.ts");
const { googleEventId, toGoogleEvent, planGoogleSync, syncGoogleCalendarForUser } = require("../src/lib/googleCalendar/exportSync.ts");

// ── 가짜 구글 ──
function fakeGoogle() {
  const google = { events: new Map(), calls: [], tokenStatus: 200, version: 0 };
  google.editInGoogle = (id) => {
    google.events.get(id).etag = `"user-${++google.version}"`;
  };
  global.fetch = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const reply = (status, body) => ({ status, ok: status < 300, text: async () => (body ? JSON.stringify(body) : ""), json: async () => body });
    if (String(url).startsWith("https://oauth2.googleapis.com/token")) {
      return google.tokenStatus === 200 ? reply(200, { access_token: "access" }) : reply(google.tokenStatus, { error: "invalid_grant" });
    }
    const match = String(url).match(/\/events(?:\/([^/?]+))?$/);
    const id = match?.[1];
    const ifMatch = init.headers?.["If-Match"];
    google.calls.push(`${method} ${id ?? ""}`.trim());
    const existing = id ? google.events.get(id) : null;
    if (method === "POST") {
      const body = JSON.parse(init.body);
      if (google.events.has(body.id)) return reply(409);
      google.events.set(body.id, { body, etag: `"v${++google.version}"` });
      return reply(200, { etag: google.events.get(body.id).etag });
    }
    if (method === "PUT") {
      if (!existing) return reply(404);
      if (ifMatch && ifMatch !== existing.etag) return reply(412);
      existing.body = JSON.parse(init.body);
      existing.etag = `"v${++google.version}"`;
      return reply(200, { etag: existing.etag });
    }
    if (method === "DELETE") {
      if (!existing) return reply(410);
      if (ifMatch && ifMatch !== existing.etag) return reply(412);
      google.events.delete(id);
      return reply(204);
    }
    return reply(404);
  };
  return google;
}

// ── 가짜 Supabase (google_calendar_exports 저장만) ──
function fakeSupabase(row) {
  return {
    row,
    from: () => ({
      update: (patch) => ({
        eq: async () => {
          Object.assign(row, patch);
          return { error: null };
        },
      }),
    }),
  };
}

function newRow() {
  return {
    user_id: "user-1",
    refresh_token_sealed: sealToken("refresh", "user-1"),
    calendar_id: "cal@group.calendar.google.com",
    synced_events: {},
    google_edited: [],
    needs_reconnect: false,
    last_synced_at: null,
    last_error: null,
  };
}

const NOW = "2026-12-02T03:00:00.000Z";
const sync = (supabase) => syncGoogleCalendarForUser(supabase, supabase.row, { deadlineMs: Date.now() + 10_000, nowIso: NOW });
const study = (n, start = "2026-12-05T14:00:00+09:00", end = "2026-12-05T15:00:00+09:00") => ({ uid: `block-${n}@snoti.app`, dtstart: start, dtend: end, summary: `공부 ${n}` });

test("토큰은 암호화해서 저장하고, 다른 사람 행에서는 풀리지 않는다", () => {
  const sealed = sealToken("refresh-token", "user-1");
  assert.ok(!sealed.includes("refresh-token"));
  assert.equal(unsealToken(sealed, "user-1"), "refresh-token");
  assert.throws(() => unsealToken(sealed, "user-2"));
});

test("구글 일정 ID는 구글이 허용하는 글자(0-9, a-v)만 쓰고 늘 같다", () => {
  const id = googleEventId("block-1@snoti.app");
  assert.match(id, /^[0-9a-v]{5,1024}$/);
  assert.equal(id, googleEventId("block-1@snoti.app"));
});

test("하루 종일은 날짜로, 시각 일정은 시각으로 바꾸고 구글 기본 알림은 끈다", () => {
  const allDay = toGoogleEvent({ uid: "exam", dtstart: "2026-12-10", dtend: "2026-12-11", summary: "[시험]", allDay: true });
  assert.deepEqual(allDay.body.start, { date: "2026-12-10" });
  assert.deepEqual(allDay.body.end, { date: "2026-12-11" });
  assert.equal(allDay.end, "2026-12-11T00:00:00+09:00");
  const timed = toGoogleEvent(study(1));
  assert.deepEqual(timed.body.start, { dateTime: "2026-12-05T05:00:00.000Z", timeZone: "Asia/Seoul" });
  assert.deepEqual(timed.body.reminders, { useDefault: false });
});

test("계획: 사라진 일정 중 지난 건 기록만 지우고(구글엔 남김), 앞으로의 건 구글에서도 지운다", () => {
  const synced = {
    past: { id: "p", hash: "h", etag: "e", end: "2026-11-20T10:00:00+09:00" },
    future: { id: "f", hash: "h", etag: "e", end: "2026-12-20T10:00:00+09:00" },
  };
  const ops = planGoogleSync([], synced, new Set(), NOW);
  assert.deepEqual(ops.map((op) => `${op.kind}:${op.uid}`).sort(), ["delete:future", "forget:past"]);
});

test("처음엔 모두 추가하고, 그다음엔 바뀐 것만 보낸다", async () => {
  const google = fakeGoogle();
  const supabase = fakeSupabase(newRow());
  snotiEvents = [study(1), study(2)];
  await sync(supabase);
  assert.equal(google.events.size, 2);
  assert.ok(supabase.row.last_synced_at);

  google.calls = [];
  await sync(supabase);
  assert.deepEqual(google.calls, [], "안 바뀌었으면 구글에 아무것도 안 보낸다");

  snotiEvents = [study(1, "2026-12-05T16:00:00+09:00", "2026-12-05T17:00:00+09:00"), study(2)];
  await sync(supabase);
  assert.deepEqual(google.calls, [`PUT ${googleEventId("block-1@snoti.app")}`]);
  assert.equal(google.events.get(googleEventId("block-1@snoti.app")).body.start.dateTime, "2026-12-05T07:00:00.000Z");
});

test("Snoti에서 지운 앞으로의 일정은 구글에서도 지운다", async () => {
  const google = fakeGoogle();
  const supabase = fakeSupabase(newRow());
  snotiEvents = [study(1), study(2)];
  await sync(supabase);
  snotiEvents = [study(1)];
  await sync(supabase);
  assert.equal(google.events.size, 1);
  assert.deepEqual(Object.keys(supabase.row.synced_events), ["block-1@snoti.app"]);
});

test("구글에서 직접 고친 일정은 존중한다 — 덮어쓰지도 지우지도 않고, 다시 맞추기를 누르면 덮어쓴다", async () => {
  const google = fakeGoogle();
  const supabase = fakeSupabase(newRow());
  const id = googleEventId("block-1@snoti.app");
  snotiEvents = [study(1)];
  await sync(supabase);

  google.editInGoogle(id); // 사용자가 구글에서 시간을 고침
  snotiEvents = [study(1, "2026-12-05T18:00:00+09:00", "2026-12-05T19:00:00+09:00")]; // Snoti에서도 바뀜
  await sync(supabase);
  assert.match(google.events.get(id).etag, /^"user-/, "구글에서 고친 내용이 남아 있다");
  assert.deepEqual(supabase.row.google_edited, ["block-1@snoti.app"]);

  google.calls = [];
  await sync(supabase);
  assert.deepEqual(google.calls, [], "그 뒤로는 그 일정을 건드리지 않는다");

  // 다시 스노티 일정에 맞추기(google_edited 비움) → 같은 ID가 있어 409 → 덮어쓴다
  supabase.row.google_edited = [];
  await sync(supabase);
  assert.equal(google.events.get(id).body.start.dateTime, "2026-12-05T09:00:00.000Z");
  assert.deepEqual(supabase.row.google_edited, []);
});

test("구글에서 지운 일정은 다시 만들지 않는다", async () => {
  const google = fakeGoogle();
  const supabase = fakeSupabase(newRow());
  snotiEvents = [study(1)];
  await sync(supabase);
  google.events.clear(); // 사용자가 구글에서 지움
  snotiEvents = [study(1, "2026-12-05T18:00:00+09:00", "2026-12-05T19:00:00+09:00")];
  await sync(supabase);
  assert.equal(google.events.size, 0);
  assert.deepEqual(supabase.row.google_edited, ["block-1@snoti.app"]);
});

test("구글에서 고친 일정은 Snoti에서 지워도 구글에 남긴다", async () => {
  const google = fakeGoogle();
  const supabase = fakeSupabase(newRow());
  snotiEvents = [study(1)];
  await sync(supabase);
  google.editInGoogle(googleEventId("block-1@snoti.app"));
  snotiEvents = [];
  await sync(supabase);
  assert.equal(google.events.size, 1);
  assert.deepEqual(supabase.row.synced_events, {});
});

test("구글 연결이 끊기면 다시 연결하라고 표시하고 보내지 않는다", async () => {
  const google = fakeGoogle();
  google.tokenStatus = 400;
  const supabase = fakeSupabase(newRow());
  snotiEvents = [study(1)];
  await sync(supabase);
  assert.equal(supabase.row.needs_reconnect, true);
  assert.equal(google.events.size, 0);
});

test("시간이 다 되면 멈추고, 다음 차례에 남은 것을 이어서 보낸다", async () => {
  const google = fakeGoogle();
  const supabase = fakeSupabase(newRow());
  snotiEvents = [study(1), study(2), study(3)];
  const first = await syncGoogleCalendarForUser(supabase, supabase.row, { deadlineMs: Date.now() - 1, nowIso: NOW });
  assert.equal(first.applied, 0);
  assert.equal(first.remaining, 3);
  await sync(supabase);
  assert.equal(google.events.size, 3);
});

test("0분짜리 마감은 Google에 1분짜리로 보낸다(시작=끝은 거절될 수 있어서)", () => {
  const { body } = toGoogleEvent({ uid: "deadline", dtstart: "2026-12-05T23:59:00+09:00", dtend: "2026-12-05T23:59:00+09:00", summary: "[마감] 과제" });
  assert.equal(body.start.dateTime, "2026-12-05T14:59:00.000Z");
  assert.equal(body.end.dateTime, "2026-12-05T15:00:00.000Z");
});

test("Google이 일정 하나를 거절해도 나머지는 계속 보내고, 몇 개 못 보냈는지 남긴다", async () => {
  const google = fakeGoogle();
  const original = global.fetch;
  const badId = googleEventId("block-2@snoti.app");
  global.fetch = async (url, init = {}) => {
    if (String(url).includes("/calendar/v3/") && (init.method ?? "GET") === "POST" && JSON.parse(init.body).id === badId) {
      return { status: 400, ok: false, text: async () => JSON.stringify({ error: "bad" }) };
    }
    return original(url, init);
  };
  const supabase = fakeSupabase(newRow());
  snotiEvents = [study(1), study(2), study(3), study(4), study(5), study(6)];
  await sync(supabase);
  assert.equal(google.events.size, 5);
  assert.ok(!google.events.has(badId));
  assert.match(supabase.row.last_error, /1개/);
  assert.ok(supabase.row.last_synced_at);
});
