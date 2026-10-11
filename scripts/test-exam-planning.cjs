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
const { planExamStudyBlocks, calculateExamPriority, calculateAvailableStudyTime, calculateSubjectStudyAllocation, placeStudyBlocks } = require("../src/lib/scheduling/placeStudyBlocks.ts");
const { DEFAULT_EXAM_SETTINGS, applyStudyFeedback } = require("../src/lib/scheduling/examConfig.ts");

const now = "2026-10-11T07:00:00+09:00";
const semester = { startDate: "2026-10-01", endDate: "2026-10-30" };
const task = (id, date, importance = 3) => ({ id, courseId: id, title: id, dueDate: date, gradeWeight: 30,
  estimatedMinutes: 3000, settings: { ...DEFAULT_EXAM_SETTINGS, importance, dateAdjustments: {} } });
const tasks = [task("Physics", "2026-10-14"), task("Math", "2026-10-15"), task("Psychology", "2026-10-17")];
const input = { now, semester, tasks, dailyMaxMinutes: 180, existingBlocks: [] };
const duration = (b) => (Date.parse(b.endsAt) - Date.parse(b.startsAt)) / 60000;
function savedBlocks(plan) {
  return plan.placed.map((b, i) => ({ ...b, id: `saved-${i}`, tone: "study", status: "scheduled", isAiPlaced: true, isLocked: false }));
}
function persistedTasks(plan) {
  return tasks.map((t) => ({ ...t, settings: { ...t.settings, initialMinutes: plan.allocations.find((a) => a.taskId === t.id).initialMinutes } }));
}

test("importance dominates with only a modest urgency correction; urgency rises the next day", () => {
  assert.equal(calculateExamPriority(tasks[0], "2026-10-11"), 1.1);
  assert.equal(calculateExamPriority(tasks[0], "2026-10-12"), 1.25);
  assert.equal(calculateExamPriority(tasks[2], "2026-10-11"), 1);
  assert.ok(calculateExamPriority(task("Important", "2026-10-20", 5), "2026-10-11") > calculateExamPriority(tasks[0], "2026-10-11"));
  const result = planExamStudyBlocks(input);
  assert.ok(result.allocations.every((a) => a.plannedMinutes > 0));
  assert.ok(result.allocations[0].targetMinutes / result.allocations[2].targetMinutes < 1.2);
});

test("decreasing Psychology reallocates time and preserves original allocation floors", () => {
  const original = planExamStudyBlocks(input);
  const feedback = { courseId: "Psychology", action: "decrease", intensity: 1, date: null };
  const nextTasks = persistedTasks(original).map((t) => t.id === "Psychology" ? { ...t, settings: applyStudyFeedback(t.settings, feedback) } : t);
  const result = planExamStudyBlocks({ ...input, tasks: nextTasks, existingBlocks: savedBlocks(original), feedback });
  assert.ok(result.allocations[2].plannedMinutes < original.allocations[2].plannedMinutes);
  assert.ok(result.allocations[0].targetMinutes > original.allocations[0].plannedMinutes);
  for (const a of result.allocations) assert.ok(a.targetMinutes >= Math.floor(a.initialMinutes * 0.65));
  assert.ok(result.placed.reduce((n, b) => n + duration(b), 0) <= result.availableMinutes);
});

test("fixed, cross-midnight, past, completed, manual and locked blocks stay unchanged", () => {
  const original = savedBlocks(planExamStudyBlocks(input));
  const protectedBlocks = [
    { ...original[0], id: "locked", isLocked: true },
    { ...original[1], id: "completed", status: "completed" },
    { ...original[2], id: "manual", isAiPlaced: false },
    { ...original[0], id: "past", startsAt: "2026-10-10T12:00:00+09:00", endsAt: "2026-10-10T13:00:00+09:00" },
    { ...original[0], id: "overnight", taskId: null, tone: "personal", startsAt: "2026-10-10T22:00:00+09:00", endsAt: "2026-10-11T10:00:00+09:00" },
  ];
  const before = JSON.stringify(protectedBlocks);
  const result = planExamStudyBlocks({ ...input, existingBlocks: protectedBlocks });
  assert.deepEqual(result.replaceIds, []);
  assert.equal(JSON.stringify(protectedBlocks), before);
  for (const b of result.placed) for (const fixed of protectedBlocks) {
    assert.ok(Date.parse(b.endsAt) <= Date.parse(fixed.startsAt) - 3600000 || Date.parse(b.startsAt) >= Date.parse(fixed.endsAt) + 3600000);
  }
});

test("exam time, current time, semester end, and unique slots are respected", () => {
  const result = planExamStudyBlocks({ ...input, now: "2026-10-11T15:17:00+09:00", tasks: [
    { ...tasks[0], dueDate: "2026-10-11", settings: { ...tasks[0].settings, examTime: "18:00" } }, tasks[1],
  ] });
  assert.ok(result.placed.some((b) => b.taskId === "Physics"));
  for (const b of result.placed) {
    assert.ok(Date.parse(b.startsAt) >= Date.parse("2026-10-11T15:17:00+09:00"));
    if (b.taskId === "Physics") assert.ok(Date.parse(b.endsAt) <= Date.parse("2026-10-11T18:00:00+09:00"));
    else assert.ok(Date.parse(b.endsAt) <= Date.parse("2026-10-15T00:00:00+09:00"));
  }
  assert.equal(new Set(result.placed.map((b) => b.startsAt)).size, result.placed.length);
  const expired = planExamStudyBlocks({ ...input, tasks: [task("Expired", "2026-10-10")] });
  assert.equal(expired.placed.length, 0);
});

test("availability deducts sleep, overlapping commitments, buffers and existing study; no overfill", () => {
  const fixed = { startsAt: "2026-10-11T08:00:00+09:00", endsAt: "2026-10-11T10:00:00+09:00", tone: "study" };
  const limits = calculateAvailableStudyTime({ ...input, tasks, fixedBlocks: [fixed], semester: { startDate: "2026-10-11", endDate: "2026-10-11" } });
  assert.equal(limits["2026-10-11"], 60);
  const busy = { startsAt: "2026-10-11T00:00:00+09:00", endsAt: "2026-10-12T00:00:00+09:00" };
  assert.equal(calculateAvailableStudyTime({ ...input, tasks, fixedBlocks: [busy, busy], semester: { startDate: "2026-10-11", endDate: "2026-10-11" } })["2026-10-11"], 0);
});

test("feedback bounds survive repetition and a capped increase does not inflate time", () => {
  let settings = { ...DEFAULT_EXAM_SETTINGS };
  const feedback = { courseId: "Physics", action: "increase", intensity: 1, date: null };
  for (let i = 0; i < 30; i++) settings = applyStudyFeedback(settings, feedback);
  assert.equal(settings.adjustment, 1.35);
  const original = planExamStudyBlocks(input);
  const result = planExamStudyBlocks({ ...input, tasks: persistedTasks(original).map((t) => t.id === "Physics" ? { ...t, settings: { ...t.settings, adjustment: 1.35 } } : t),
    existingBlocks: savedBlocks(original), feedback, previousAdjustments: { Physics: 1.35 } });
  assert.equal(result.allocations[0].targetMinutes, original.allocations[0].plannedMinutes);
  for (let i = 0; i < 30; i++) settings = applyStudyFeedback(settings, { ...feedback, action: "decrease" });
  assert.equal(settings.adjustment, 0.75);
});

test("date-scoped feedback preserves other dates and leaves reduced study time free", () => {
  const original = planExamStudyBlocks(input);
  const existingBlocks = savedBlocks(original);
  const feedback = { courseId: null, action: "decrease", intensity: 2, date: "2026-10-11" };
  const nextTasks = persistedTasks(original).map((t) => ({ ...t, settings: applyStudyFeedback(t.settings, feedback) }));
  const result = planExamStudyBlocks({ ...input, tasks: nextTasks, existingBlocks, feedback });
  assert.ok(result.replaceIds.every((id) => existingBlocks.find((b) => b.id === id).startsAt.startsWith(feedback.date)));
  assert.ok(result.placed.every((b) => b.startsAt.startsWith(feedback.date)));
  assert.ok(result.placed.reduce((n, b) => n + duration(b), 0) < existingBlocks.filter((b) => b.startsAt.startsWith(feedback.date)).reduce((n, b) => n + duration(b), 0));
});

test("unused capacity is consumed before taking time from other subjects", () => {
  const original = planExamStudyBlocks(input);
  const existingBlocks = savedBlocks(original).filter((_, i) => i % 2 === 0);
  const feedback = { courseId: "Physics", action: "increase", intensity: 1, date: null };
  const result = planExamStudyBlocks({ ...input, existingBlocks, feedback });
  for (const a of result.allocations.filter((a) => a.courseId !== "Physics")) assert.equal(a.targetMinutes, a.beforeMinutes);
  assert.ok(result.allocations[0].targetMinutes > result.allocations[0].beforeMinutes);
});

test("allocation honors caps and conserves its budget", () => {
  assert.deepEqual(calculateSubjectStudyAllocation(100, [1, 1], [10, 200]), [10, 90]);
  assert.equal(calculateSubjectStudyAllocation(50, [1, 1], [200, 200], [40, 40]).reduce((a, b) => a + b, 0), 50);
});

test("existing assignment placement still splits and avoids fixed schedules", () => {
  const result = placeStudyBlocks({ semester, today: "2026-10-11", dailyMaxMinutes: 180,
    tasks: [{ ...tasks[0], estimatedMinutes: 150 }], fixedBlocks: [] });
  assert.equal(result.placed.length, 3);
  assert.equal(result.placed.reduce((sum, b) => sum + duration(b), 0), 150);
});

test("regeneration replaces existing future sessions instead of appending duplicates", () => {
  const original = planExamStudyBlocks(input);
  const existing = savedBlocks(original);
  const result = planExamStudyBlocks({ ...input, tasks: persistedTasks(original), existingBlocks: existing });
  assert.deepEqual(new Set(result.replaceIds), new Set(existing.map((b) => b.id)));
  const finalBlocks = [...existing.filter((b) => !result.replaceIds.includes(b.id)), ...result.placed];
  assert.equal(new Set(finalBlocks.map((b) => `${b.taskId}:${b.startsAt}:${b.endsAt}`)).size, finalBlocks.length);
});

test("subsequent global regeneration preserves saved date-specific choices", () => {
  const original = planExamStudyBlocks(input);
  const date = "2026-10-11";
  const feedback = { courseId: null, action: "decrease", intensity: 1, date };
  const nextTasks = persistedTasks(original).map((t) => ({ ...t, settings: applyStudyFeedback(t.settings, feedback) }));
  const changed = planExamStudyBlocks({ ...input, tasks: nextTasks, existingBlocks: savedBlocks(original), feedback });
  const saved = savedBlocks(original).filter((b) => !changed.replaceIds.includes(b.id));
  saved.push(...savedBlocks(changed).map((b) => ({ ...b, id: `adjusted-${b.id}` })));
  const next = planExamStudyBlocks({ ...input, tasks: nextTasks, existingBlocks: saved });
  assert.ok(saved.filter((b) => b.startsAt.startsWith(date)).every((b) => !next.replaceIds.includes(b.id)));
  assert.ok(next.placed.every((b) => !b.startsAt.startsWith(date)));
});

test("block-length preferences and progress limit the required workload", () => {
  for (const sessionMinutes of [40, 50, 90]) {
    const result = planExamStudyBlocks({ ...input, tasks: [{ ...tasks[0], estimatedMinutes: 400,
      settings: { ...tasks[0].settings, sessionMinutes, progress: 50 } }] });
    assert.ok(result.placed.every((b) => duration(b) <= sessionMinutes));
    assert.equal(result.placed.reduce((sum, b) => sum + duration(b), 0), 200);
  }
});

test("existing AI parser's mock path understands the requested Korean feedback examples", async () => {
  process.env.MOCK_AI = "true";
  const { extractStudyFeedback } = require("../src/lib/quickadd/extract.ts");
  const physics = "11111111-1111-4111-8111-111111111111";
  const math = "22222222-2222-4222-8222-222222222222";
  const psychology = "33333333-3333-4333-8333-333333333333";
  const courses = [{ id: physics, name: "물리학" }, { id: math, name: "수학" }, { id: psychology, name: "심리학" }];
  for (const [text, courseId, action, date] of [
    ["심리학 공부 시간을 줄이고 싶어.", psychology, "decrease", null],
    ["물리 공부 시간을 늘려줘.", physics, "increase", null],
    ["수학 시간이 너무 많아.", math, "decrease", null],
    ["오늘은 공부를 조금 덜 하고 싶어.", null, "decrease", "2026-10-11"],
    ["물리를 더 우선해서 배치해줘.", physics, "increase", null],
  ]) {
    const actual = await extractStudyFeedback(text, courses, "2026-10-11");
    assert.equal(actual.courseId, courseId); assert.equal(actual.action, action); assert.equal(actual.date, date);
  }
  await assert.rejects(extractStudyFeedback("물리는 늘리고 수학은 줄여줘", courses, "2026-10-11"));
  await assert.rejects(extractStudyFeedback("없는 과목을 늘려줘", courses, "2026-10-11"));
});

test("reported progress and completed history are not subtracted twice; missed sessions are not credited", () => {
  const existing = { id: "history", taskId: "Physics", startsAt: "2026-10-10T12:00:00+09:00", endsAt: "2026-10-10T13:40:00+09:00",
    tone: "study", status: "completed", isAiPlaced: true, isLocked: false, actualMinutes: 100 };
  const done = planExamStudyBlocks({ ...input, tasks: [{ ...tasks[0], estimatedMinutes: 200, settings: { ...tasks[0].settings, progress: 50 } }], existingBlocks: [existing] });
  assert.equal(done.allocations[0].plannedMinutes, 100);
  const missed = planExamStudyBlocks({ ...input, tasks: [{ ...tasks[0], estimatedMinutes: 200 }], existingBlocks: [{ ...existing, status: "incomplete", actualMinutes: 0 }] });
  assert.equal(missed.allocations[0].plannedMinutes, 200);
});

function calendarClient(row, failure = null) {
  return {
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    from: () => {
      let single = false;
      let error = failure;
      const query = {
        select(columns) {
          // 마이그레이션 전 DB에서 새 열을 명시하면 발생하는 오류를 재현한다.
          if (!Object.hasOwn(row, "is_locked") && /\bis_locked\b|\bexam_kind\b/.test(columns)) {
            error = { message: "column schedule_blocks.is_locked does not exist", code: "42703" };
          }
          return query;
        },
        eq: () => query, gte: () => query, lte: () => query, order: () => query,
        maybeSingle() { single = true; return query; },
        then(resolve, reject) { return Promise.resolve({ data: error ? null : single ? row : [row], error }).then(resolve, reject); },
      };
      return query;
    },
  };
}

test("home and calendar load legacy schedules before the exam migration without a missing-column error", async () => {
  const { loadScheduleBlocks, loadScheduleBlockById } = require("../src/lib/supabase/scheduleBlocks.ts");
  const row = { id: "legacy", title: "Existing class", tone: "class", starts_at: "2026-10-11T09:00:00+09:00",
    ends_at: "2026-10-11T10:00:00+09:00", course_id: "Physics", is_ai_placed: false, status: "scheduled",
    courses: { name: "Physics" }, duplicate_assignment: null };
  const [blocks, detail] = await Promise.all([
    loadScheduleBlocks(calendarClient(row), { from: "2026-10-11", to: "2026-10-11" }),
    loadScheduleBlockById(calendarClient(row), row.id),
  ]);
  assert.equal(blocks[0].title, row.title);
  assert.equal(blocks[0].isLocked, false);
  assert.equal(blocks[0].examKind, null);
  assert.equal(detail.id, row.id);
  assert.equal(detail.courseName, "Physics");
});

test("calendar keeps new exam metadata after migration and reports unrelated query failures", async () => {
  const { loadScheduleBlocks } = require("../src/lib/supabase/scheduleBlocks.ts");
  const row = { id: "new-exam", title: "Exam study", tone: "study", starts_at: now, ends_at: "2026-10-11T08:00:00+09:00",
    is_ai_placed: true, is_locked: true, exam_kind: "midterm", status: "scheduled", courses: null, duplicate_assignment: null };
  const blocks = await loadScheduleBlocks(calendarClient(row), { from: "2026-10-11", to: "2026-10-11" });
  assert.equal(blocks[0].isLocked, true);
  assert.equal(blocks[0].examKind, "midterm");
  await assert.rejects(loadScheduleBlocks(calendarClient(row, { message: "permission denied" }), { from: "2026-10-11", to: "2026-10-11" }), /permission denied/);
});
