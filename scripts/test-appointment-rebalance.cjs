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

const { planStudyBlockMoves } = require("../src/lib/scheduling/appointmentRebalance.ts");
const { blocksAfterDeadline, upcomingUnstartedBlocks, assignmentDeadlineAt } = require("../src/lib/supabase/assignmentPlacement.ts");
const { isMissedStudyBlock } = require("../src/lib/supabase/missedStudy.ts");
const { notificationMessage } = require("../src/lib/notifications/messageFor.ts");

test("못 한 공부: 지나간 '예정' 공부만, 최근 일주일 것만", () => {
  const missedNow = "2026-10-29T10:00:00+09:00";
  assert.equal(isMissedStudyBlock(study("a", "2026-10-28T19:00:00+09:00", "2026-10-28T20:00:00+09:00"), missedNow), true);
  assert.equal(isMissedStudyBlock(study("b", "2026-10-28T19:00:00+09:00", "2026-10-28T20:00:00+09:00", { status: "completed" }), missedNow), false);
  assert.equal(isMissedStudyBlock(study("c", "2026-10-29T13:00:00+09:00", "2026-10-29T14:00:00+09:00"), missedNow), false);
  assert.equal(isMissedStudyBlock(study("d", "2026-10-10T13:00:00+09:00", "2026-10-10T14:00:00+09:00"), missedNow), false);
});

test("못 한 공부 다시 배치: 앞으로의 빈 시간으로, 마감 지난 건 따로", () => {
  const missedNow = "2026-10-29T10:00:00+09:00";
  const missed = [
    study("a", "2026-10-27T19:00:00+09:00", "2026-10-27T20:00:00+09:00"), // 마감 없음 → 오늘부터 3일 안
    study("b", "2026-10-28T19:00:00+09:00", "2026-10-28T20:00:00+09:00", { deadlineAt: "2026-10-31T23:59:00+09:00" }),
    study("c", "2026-10-26T19:00:00+09:00", "2026-10-26T20:00:00+09:00", { deadlineAt: "2026-10-28T23:59:00+09:00" }), // 마감 지남
  ];
  const plan = planStudyBlockMoves({ semester, allBlocks: missed, blocksToMove: missed, dailyMaxMinutes: 180, now: missedNow });
  assert.deepEqual(plan.expiredBlockIds, ["c"]);
  assert.deepEqual(plan.stuckBlockIds, []);
  assert.deepEqual(plan.moves.map((m) => m.blockId).sort(), ["a", "b"]);
  for (const move of plan.moves) {
    assert.ok(Date.parse(move.placed[0].startsAt) >= Date.parse(missedNow));
  }
  const b = plan.moves.find((m) => m.blockId === "b").placed[0];
  assert.ok(Date.parse(b.endsAt) <= Date.parse("2026-10-31T23:59:00+09:00"));
});

test("마감을 앞당기면 새 마감보다 늦게 끝나는, 아직 안 한 공부만 고른다", () => {
  const blocks = [
    { id: "a", startsAt: "2026-10-30T14:00:00+09:00", endsAt: "2026-10-30T15:00:00+09:00", status: "scheduled" },
    { id: "b", startsAt: "2026-11-02T14:00:00+09:00", endsAt: "2026-11-02T15:00:00+09:00", status: "scheduled" },
    { id: "c", startsAt: "2026-11-03T14:00:00+09:00", endsAt: "2026-11-03T15:00:00+09:00", status: "completed" },
    { id: "d", startsAt: "2026-10-27T14:00:00+09:00", endsAt: "2026-10-27T15:00:00+09:00", status: "scheduled" }, // 지나감
  ];
  const deadline = assignmentDeadlineAt("2026-11-01", null);
  assert.equal(deadline, "2026-11-01T23:59:00+09:00");
  assert.deepEqual(blocksAfterDeadline(blocks, deadline, now).map((b) => b.id), ["b"]);
  assert.deepEqual(upcomingUnstartedBlocks(blocks, now).map((b) => b.id), ["a", "b"]);
});

test("아침 요약에 공부 시간 없는 과제를 덧붙인다", () => {
  assert.equal(
    notificationMessage("today_summary", null, { assignmentCount: 1, examCount: 0, classCount: 2, unplannedCount: 2 }),
    "오늘 과제 1개, 수업 2개 있어요 · 📌 공부 시간이 안 잡힌 과제 2개"
  );
  assert.equal(
    notificationMessage("today_summary", null, { assignmentCount: 0, examCount: 0, classCount: 0, unplannedCount: 1 }),
    "📌 공부 시간이 안 잡힌 과제 1개"
  );
});

test("친구 알림은 아침·저녁 알림에 묶어서 보여준다", () => {
  assert.equal(
    notificationMessage("today_summary", null, { assignmentCount: 1, examCount: 0, classCount: 0, friendCount: 2 }),
    "오늘 과제 1개 있어요 · 👋 친구 알림 2개"
  );
  assert.equal(
    notificationMessage("daily_reminder", null, { streakDays: 3, friendCount: 1 }),
    "🔥 3일째 이어가는 중! 오늘 하나만 하면 유지돼요 · 👋 친구 알림 1개"
  );
  assert.equal(
    notificationMessage("daily_reminder", null, { streakDays: 3, friendCount: 1, studyReminder: false }),
    "👋 친구 알림 1개"
  );
  assert.equal(notificationMessage("daily_reminder", null, { streakDays: 0 }), "오늘 아직 집중을 시작하지 않았어요");
});

const { planDeadlineSqueeze } = require("../src/lib/scheduling/deadlineSqueeze.ts");

test("마감 임박: 마감이 더 늦은 공부를 미뤄 자리를 만들고, 미룬 공부는 자기 마감 전 빈 시간으로 옮긴다", () => {
  const squeezeNow = "2026-10-28T19:00:00+09:00";
  const later = study("x", "2026-10-28T20:00:00+09:00", "2026-10-28T21:00:00+09:00", { deadlineAt: "2026-11-05T23:59:00+09:00" });
  const task = {
    id: "hw", courseId: "c2", title: "오늘 마감 과제", dueDate: "2026-10-28", gradeWeight: 50,
    estimatedMinutes: 100, deadlineAt: "2026-10-28T23:59:00+09:00",
  };
  const plan = planDeadlineSqueeze({ semester, allBlocks: [later], task, dailyMaxMinutes: 180, now: squeezeNow });
  assert.ok(plan, "미루는 안이 있어야 한다");
  assert.equal(plan.unplacedMinutes, 0);
  assert.equal(plan.placed.length, 2);
  for (const block of plan.placed) assert.ok(Date.parse(block.endsAt) <= Date.parse(task.deadlineAt));
  assert.deepEqual(plan.moves.map((move) => move.blockId), ["x"]);
  const moved = plan.moves[0].placed[0];
  assert.ok(Date.parse(moved.endsAt) <= Date.parse(later.deadlineAt));
  for (const block of plan.placed) assert.ok(!overlapsRange(moved, block), "미룬 공부가 새 공부와 겹침");
});

test("마감 임박: 마감이 더 이르거나 고정된 공부는 미루지 않는다", () => {
  const squeezeNow = "2026-10-28T19:00:00+09:00";
  const task = {
    id: "hw", courseId: "c2", title: "오늘 마감 과제", dueDate: "2026-10-28", gradeWeight: 50,
    estimatedMinutes: 100, deadlineAt: "2026-10-28T23:59:00+09:00",
  };
  const urgent = study("u", "2026-10-28T20:00:00+09:00", "2026-10-28T21:00:00+09:00", { deadlineAt: "2026-10-28T22:00:00+09:00" });
  const locked = study("l", "2026-10-28T20:00:00+09:00", "2026-10-28T21:00:00+09:00", { isLocked: true });
  assert.equal(planDeadlineSqueeze({ semester, allBlocks: [urgent], task, dailyMaxMinutes: 180, now: squeezeNow }), null);
  assert.equal(planDeadlineSqueeze({ semester, allBlocks: [locked], task, dailyMaxMinutes: 180, now: squeezeNow }), null);
  const protectedLater = study("p", "2026-10-28T20:00:00+09:00", "2026-10-28T21:00:00+09:00");
  assert.equal(
    planDeadlineSqueeze({ semester, allBlocks: [protectedLater], protectedIds: new Set(["p"]), task, dailyMaxMinutes: 180, now: squeezeNow }),
    null
  );
});
