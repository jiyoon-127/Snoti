/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// Node 기본 테스트 러너와 이미 설치된 TypeScript만 사용한다.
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
const { findDisplacedStudyBlocks, planAppointmentRebalance, allDayRange } = require("../src/lib/scheduling/appointmentRebalance.ts");

const now = "2026-10-28T09:00:00+09:00";
const semester = { startDate: "2026-09-01", endDate: "2026-12-20" };
const study = (id, startsAt, endsAt, extra = {}) => ({
  id, title: `공부 ${id}`, tone: "study", status: "scheduled", isLocked: false, startsAt, endsAt, courseId: "c1", deadlineAt: null, ...extra,
});
const overlapsRange = (a, b) => Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.startsAt) < Date.parse(a.endsAt);

test("약속과 겹치는, 아직 안 한·고정 안 된·앞으로의 공부만 옮길 대상이다", () => {
  const appointment = { startsAt: "2026-10-29T18:00:00+09:00", endsAt: "2026-10-29T21:00:00+09:00" };
  const blocks = [
    study("a", "2026-10-29T19:00:00+09:00", "2026-10-29T20:00:00+09:00"),
    study("b", "2026-10-29T15:00:00+09:00", "2026-10-29T16:00:00+09:00"), // 안 겹침
    study("c", "2026-10-29T20:30:00+09:00", "2026-10-29T21:30:00+09:00", { isLocked: true }), // 고정
    study("d", "2026-10-29T18:00:00+09:00", "2026-10-29T19:00:00+09:00", { status: "completed" }),
    study("e", "2026-10-29T17:00:00+09:00", "2026-10-29T18:30:00+09:00", { tone: "class" }), // 수업은 안 옮김
    study("f", "2026-10-29T17:30:00+09:00", "2026-10-29T18:30:00+09:00"), // 걸쳐 있음
  ];
  assert.deepEqual(findDisplacedStudyBlocks(blocks, appointment, now).map((b) => b.id), ["a", "f"]);
});

test("옮긴 공부는 약속·다른 일정과 겹치지 않고, 서로도 겹치지 않는다", () => {
  const appointment = { startsAt: "2026-10-29T18:00:00+09:00", endsAt: "2026-10-29T22:00:00+09:00" };
  const displaced = [
    study("a", "2026-10-29T18:00:00+09:00", "2026-10-29T19:00:00+09:00"),
    study("b", "2026-10-29T20:00:00+09:00", "2026-10-29T21:30:00+09:00"),
  ];
  const other = { id: "class", startsAt: "2026-10-29T10:00:00+09:00", endsAt: "2026-10-29T12:00:00+09:00" };
  const plan = planAppointmentRebalance({
    semester, appointment, allBlocks: [...displaced, other], displaced, dailyMaxMinutes: 180, now,
  });
  assert.deepEqual(plan.stuckBlockIds, []);
  assert.equal(plan.moves.length, 2);
  const placed = plan.moves.flatMap((move) => move.placed);
  for (const block of placed) {
    assert.ok(!overlapsRange(block, appointment), `약속과 겹침: ${block.startsAt}`);
    assert.ok(!overlapsRange(block, other), `수업과 겹침: ${block.startsAt}`);
    assert.ok(Date.parse(block.startsAt) >= Date.parse(now));
  }
  assert.ok(!overlapsRange(placed[0], placed[1]));
  // 원래 길이 그대로 (60분, 90분)
  const lengths = plan.moves.map((m) => m.placed.reduce((sum, p) => sum + (Date.parse(p.endsAt) - Date.parse(p.startsAt)) / 60000, 0));
  assert.deepEqual(lengths, [60, 90]);
});

test("과제 마감이 있으면 마감 전으로만 옮기고, 자리가 없으면 그대로 둔다", () => {
  // 내일 하루 종일 약속인데, 과제 마감이 내일 낮 → 오늘 남은 시간에 넣어야 함
  const appointment = allDayRange("2026-10-29");
  const displaced = [
    study("a", "2026-10-29T10:00:00+09:00", "2026-10-29T11:00:00+09:00", { deadlineAt: "2026-10-29T13:00:00+09:00" }),
  ];
  const plan = planAppointmentRebalance({ semester, appointment, allBlocks: displaced, displaced, dailyMaxMinutes: 180, now });
  assert.equal(plan.moves.length, 1);
  const [moved] = plan.moves[0].placed;
  assert.ok(moved.startsAt < "2026-10-29" || Date.parse(moved.endsAt) <= Date.parse("2026-10-29T00:00:00+09:00"), moved.startsAt);

  // 오늘도 꽉 차 있으면 못 옮김 → stuck
  const busyToday = { id: "busy", startsAt: "2026-10-28T08:00:00+09:00", endsAt: "2026-10-29T00:00:00+09:00" };
  const stuckPlan = planAppointmentRebalance({
    semester, appointment, allBlocks: [...displaced, busyToday], displaced, dailyMaxMinutes: 180, now,
  });
  assert.deepEqual(stuckPlan.stuckBlockIds, ["a"]);
  assert.equal(stuckPlan.moves.length, 0);
});

test("하루 종일 약속은 그날 0시~다음 날 0시(KST)", () => {
  assert.deepEqual(allDayRange("2026-10-31"), {
    startsAt: "2026-10-31T00:00:00+09:00",
    endsAt: "2026-11-01T00:00:00+09:00",
  });
});
