/* eslint-disable @typescript-eslint/no-require-imports -- Match the existing dependency-free TS test harness. */
const fs = require("node:fs");
const ts = require("typescript");
const Module = require("node:module");
const path = require("node:path");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  return resolveFilename.call(this, request.startsWith("@/") ? path.join(__dirname, "../src", request.slice(2)) : request, parent, ...rest);
};
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const test = require("node:test");
const assert = require("node:assert/strict");
const { homeTimelineWindow, homeScheduleRange, layoutHomeTimeline, homeScheduleState, nextHomeSchedule } = require("../src/lib/scheduling/homeTimeline.ts");
const { loadScheduleBlocksOverlapping, loadScheduleBlocks } = require("../src/lib/supabase/scheduleBlocks.ts");
const { saveTodayCheckin, loadTodayCheckin } = require("../src/lib/supabase/checkins.ts");
const at = (time, day = "2026-11-13") => `${day}T${time}:00+09:00`;
const now = Date.parse(at("14:35"));
const block = (id, start, end, extra = {}) => ({ id, title: id, startsAt: at(start), endsAt: at(end), status: "scheduled", tone: "study", isAiPlaced: false, ...extra });

test("14:35 gives 13:00–16:00, including empty hours, independently of browser timezone", () => {
  const original = process.env.TZ;
  try {
    for (const zone of ["UTC", "America/Los_Angeles", "Asia/Seoul"]) {
      process.env.TZ = zone;
      assert.deepEqual(homeTimelineWindow(now), { start: Date.parse(at("13:00")), end: Date.parse(at("16:00")) });
      assert.deepEqual(layoutHomeTimeline([], now), []);
    }
  } finally { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; }
});

test("14:20–15:10 uses actual start and duration, leaving the surrounding empty space", () => {
  const [entry] = layoutHomeTimeline([block("one", "14:20", "15:10")], now);
  assert.equal(entry.startMinute, 80);
  assert.equal(entry.durationMinutes, 50);
  assert.equal(entry.columns, 1);
  assert.equal(entry.column, 0);
});

test("consecutive events reuse a column; overlapping events are independently visible", () => {
  const entries = layoutHomeTimeline([
    block("a", "14:00", "15:00"), block("b", "14:20", "14:40"),
    block("c", "14:40", "15:10"), block("d", "15:10", "15:30"),
  ], now);
  assert.deepEqual(entries.map((e) => [e.item.id, e.column, e.columns]), [["a", 0, 2], ["b", 1, 2], ["c", 1, 2], ["d", 0, 1]]);
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
    const a = entries[i], b = entries[j];
    if (a.startMinute < b.startMinute + b.durationMinutes && b.startMinute < a.startMinute + a.durationMinutes) assert.notEqual(a.column, b.column);
  }
});

test("nested, identical and chained overlaps have stable separate columns without mutating input", () => {
  const input = [block("z", "13:00", "16:00"), block("b", "14:00", "15:00"), block("a", "14:00", "15:00"), block("c", "15:00", "15:30")];
  const before = JSON.stringify(input);
  const entries = layoutHomeTimeline(input, now);
  assert.deepEqual(entries.map((e) => e.item.id), ["z", "a", "b", "c"]);
  assert.ok(entries.every((e) => e.columns === 3));
  assert.equal(JSON.stringify(input), before);
});

test("events crossing the visible range are clipped and flagged; exact outside boundaries are excluded", () => {
  const entries = layoutHomeTimeline([
    block("before", "12:00", "13:00"), block("after", "16:00", "17:00"),
    block("cross", "12:30", "16:30"),
  ], now);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].startMinute, 0);
  assert.equal(entries[0].durationMinutes, 180);
  assert.equal(entries[0].continuesBefore, true);
  assert.equal(entries[0].continuesAfter, true);
});

test("midnight, month and year boundaries keep a three-hour window and overnight events", () => {
  for (const [day, previous] of [["2026-11-14", "2026-11-13"], ["2026-12-01", "2026-11-30"], ["2027-01-01", "2026-12-31"]]) {
    const midnightNow = Date.parse(at("00:20", day));
    assert.deepEqual(homeTimelineWindow(midnightNow), { start: Date.parse(at("23:00", previous)), end: Date.parse(at("02:00", day)) });
    const [entry] = layoutHomeTimeline([block("overnight", "22:00", "01:00", { startsAt: at("22:00", previous), endsAt: at("01:00", day) })], midnightNow);
    assert.equal(entry.startMinute, 0);
    assert.equal(entry.durationMinutes, 120);
    assert.equal(entry.continuesBefore, true);
  }
});

test("hour rollover shifts both boundaries, including the next date near midnight", () => {
  const before = homeTimelineWindow(Date.parse(at("14:59")));
  const after = homeTimelineWindow(Date.parse(at("15:00")));
  assert.equal(after.start - before.start, 3600000);
  assert.equal(after.end - before.end, 3600000);
  assert.equal(homeTimelineWindow(Date.parse(at("23:59"))).end, Date.parse(at("01:00", "2026-11-14")));
});

test("home fetch covers today's later schedules and the visible dates on either side of midnight", () => {
  assert.deepEqual(homeScheduleRange(now), { startsAt: new Date(at("00:00")).toISOString(), endsAt: new Date(at("00:00", "2026-11-14")).toISOString() });
  assert.equal(homeScheduleRange(Date.parse(at("00:20"))).startsAt, new Date(at("23:00", "2026-11-12")).toISOString());
  assert.equal(homeScheduleRange(Date.parse(at("23:35"))).endsAt, new Date(at("01:00", "2026-11-14")).toISOString());
});

test("progress, completed and incomplete states are distinct; next is a future scheduled event", () => {
  assert.equal(homeScheduleState(block("past", "13:00", "14:00"), now), "지난 일정");
  assert.equal(homeScheduleState(block("current", "14:00", "15:00"), now), "진행 중");
  assert.equal(homeScheduleState(block("done", "14:00", "15:00", { status: "completed" }), now), "완료");
  assert.equal(homeScheduleState(block("incomplete", "14:00", "15:00", { status: "incomplete" }), now), "미완료");
  assert.equal(homeScheduleState(block("future", "15:00", "16:00"), now), "예정");
  assert.equal(nextHomeSchedule([block("done", "14:40", "15:00", { status: "completed" }), block("current", "14:00", "15:00"), block("next", "15:00", "16:00")], now).id, "next");
  assert.equal(nextHomeSchedule([], now), null);
});

test("invalid ranges are ignored, and zero-duration imports remain at their actual timestamp", () => {
  const entries = layoutHomeTimeline([block("invalid", "15:00", "14:00"), block("nan", "x", "y"), block("instant", "14:35", "14:35")], now);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].startMinute, 95);
  assert.equal(entries[0].durationMinutes, 0);
});

function mockClient({ user = { id: "local-test-user" }, data = [], error = null } = {}) {
  const calls = [];
  const chain = { then(resolve) { return Promise.resolve({ data, error }).then(resolve); } };
  for (const method of ["select", "eq", "gte", "lte", "order", "upsert", "maybeSingle"]) chain[method] = (...args) => { calls.push([method, ...args]); return chain; };
  return { calls, auth: { getUser: async () => ({ data: { user } }) }, from: (table) => { calls.push(["from", table]); return chain; } };
}

test("home loader uses authenticated overlap filters; calendar loader retains date selection", async () => {
  const client = mockClient();
  const range = homeScheduleRange(now);
  assert.deepEqual(await loadScheduleBlocksOverlapping(client, range), []);
  assert.ok(client.calls.some(([method, field, value]) => method === "eq" && field === "user_id" && value === "local-test-user"));
  assert.ok(client.calls.some(([method, field, value]) => method === "lte" && field === "starts_at" && value === range.endsAt));
  assert.ok(client.calls.some(([method, field, value]) => method === "gte" && field === "ends_at" && value === range.startsAt));
  const calendar = mockClient();
  await loadScheduleBlocks(calendar, { from: "2026-10-01", to: "2026-10-02" });
  assert.ok(calendar.calls.some(([method, field, value]) => method === "gte" && field === "starts_at" && value === "2026-10-01T00:00:00+09:00"));
  assert.ok(calendar.calls.some(([method, field, value]) => method === "lte" && field === "starts_at" && value === "2026-10-02T23:59:00+09:00"));
});

test("home loader surfaces auth and read errors", async () => {
  await assert.rejects(loadScheduleBlocksOverlapping(mockClient({ user: null }), homeScheduleRange(now)), /로그인/);
  await assert.rejects(loadScheduleBlocksOverlapping(mockClient({ error: { message: "read failed" } }), homeScheduleRange(now)), /read failed/);
});

test("existing check-in persistence keeps user, KST date, score and upsert conflict key", async () => {
  const client = mockClient();
  await saveTodayCheckin(client, 4);
  const [, row, options] = client.calls.find(([method]) => method === "upsert");
  assert.equal(row.user_id, "local-test-user");
  assert.equal(row.fatigue_score, 4);
  assert.equal(row.note, null);
  assert.match(row.checkin_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(options.onConflict, "user_id,checkin_date");
  assert.deepEqual(await loadTodayCheckin(mockClient({ data: { fatigue_score: 4, note: null } })), { fatigueScore: 4, note: null });
});

test("failed check-in writes reject rather than reporting success", async () => {
  await assert.rejects(saveTodayCheckin(mockClient({ error: { message: "save failed" } }), 4), /save failed/);
});
