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
const { computeStudyStats, computeDayPeriods, buildReportSummary } = require("../src/lib/report/studyStats.ts");

const now = new Date("2026-11-20T12:00:00+09:00");
// 11/19 같은 날, 기본 60분짜리 공부
const block = (hour, status, actualMinutes, extra = {}) => ({
  startsAt: `2026-11-19T${String(hour).padStart(2, "0")}:00:00+09:00`,
  endsAt: `2026-11-19T${String(hour + 1).padStart(2, "0")}:00:00+09:00`,
  status,
  actualMinutes,
  completionMethod: status === "scheduled" ? null : "focus",
  courseId: "c1",
  courseName: "확률통계",
  ...extra,
});

test("공부 시간은 집중 모드와 직접 완료를 나누고, 이행률은 미기록을 뺀다", () => {
  const s = computeStudyStats(
    [
      block(9, "completed", 50),
      block(11, "completed", 60, { completionMethod: "manual" }),
      block(13, "incomplete", 20),
      block(15, "scheduled", null), // 미기록
      block(17, "completed", 30, { completionMethod: "adhoc" }), // 즉석 기록 — 공부 시간에만
    ],
    now
  );
  assert.equal(s.studyMinutes, 160);
  assert.equal(s.manualMinutes, 60);
  assert.equal(s.focusMinutes, 100);
  assert.equal(s.unrecordedCount, 1);
  assert.equal(s.executedMinutes, 130);
  assert.equal(s.executionRate, 130 / 180);
});

test("다시 배치되어 대체된 공부는 예정 시간이 이중으로 세어지지 않는다", () => {
  const s = computeStudyStats(
    [
      block(9, "incomplete", 20, { replacedByRebalance: true }), // 20분만 하고 다시 배치됨
      block(13, "completed", 40, { rebalancedAt: "2026-11-19T10:00:00+09:00" }), // 남은 공부를 해냄
    ],
    now
  );
  assert.equal(s.plannedMinutes, 80); // 20 + 60, 원래 60분을 다시 세지 않는다
  assert.equal(s.executedMinutes, 60);
  assert.deepEqual(s.recovery, { rebalanced: 1, done: 1, pending: 0, notDone: 0 });
});

test("회복: 해냄·남음·못 함을 나눈다. 다시 또 대체된 공부는 세지 않는다", () => {
  const moved = { rebalancedAt: "2026-11-19T08:00:00+09:00" };
  const future = { startsAt: "2026-11-21T09:00:00+09:00", endsAt: "2026-11-21T10:00:00+09:00" };
  const { recovery } = computeStudyStats(
    [
      block(9, "completed", 60, moved),
      block(11, "scheduled", null, moved), // 시간이 지났는데 기록 없음
      block(13, "incomplete", 0, { ...moved, replacedByRebalance: true }), // 또 다시 배치됨 — 제외
      block(15, "scheduled", null, { ...moved, ...future }),
    ],
    now
  );
  assert.deepEqual(recovery, { rebalanced: 3, done: 1, pending: 1, notDone: 1 });
});

test("가장 밀린 과목은 계획이 충분하고 실행 비율이 낮은 과목이다", () => {
  const other = { courseId: "c2", courseName: "선형대수" };
  const small = { courseId: "c3", courseName: "글쓰기", startsAt: "2026-11-19T20:00:00+09:00", endsAt: "2026-11-19T20:30:00+09:00" };
  const s = computeStudyStats(
    [
      block(9, "completed", 60),
      block(11, "incomplete", 10, other),
      block(13, "incomplete", 20, other),
      block(20, "incomplete", 0, small), // 계획 30분 — 너무 적어서 안 짚는다
    ],
    now
  );
  assert.equal(s.laggingSubject.courseName, "선형대수");
  const fine = computeStudyStats([block(9, "completed", 60)], now);
  assert.equal(fine.laggingSubject, null);
});

test("시간대는 완료 개수가 아니라 실행 비율로 비교하고, 기록이 5개 미만이면 고르지 않는다", () => {
  const five = (hour, actual) => Array.from({ length: 5 }, () => block(hour, "completed", actual));
  const evening = five(19, 60); // 저녁: 100%
  const morning = [...five(9, 30), ...five(10, 30)]; // 아침: 완료 개수는 더 많지만 50%
  const { best, periods } = computeDayPeriods([...morning, ...evening], now);
  assert.equal(best.key, "evening");
  assert.equal(periods.find((period) => period.key === "morning").plannedBlocks, 10);
  assert.equal(computeDayPeriods(evening.slice(0, 4), now).best, null);
});

test("시간대별 공부 시간은 즉석 공부도 더하지만, 계획 실행 비교에는 넣지 않는다", () => {
  const { periods } = computeDayPeriods(
    [
      block(20, "completed", 40, { completionMethod: "adhoc" }), // 즉석 공부 — 저녁 공부 시간에만
      block(21, "incomplete", 15), // 미완료라도 한 시간은 더한다
      block(9, "scheduled", null), // 미기록 — 공부 시간 0
    ],
    now
  );
  const evening = periods.find((period) => period.key === "evening");
  assert.equal(evening.studyMinutes, 55);
  assert.equal(evening.plannedBlocks, 1);
  assert.equal(periods.find((period) => period.key === "morning").studyMinutes, 0);
});

test("요약 문구는 과제 중심이고 회복을 말한다", () => {
  const s = computeStudyStats(
    [
      block(9, "completed", 60, { rebalancedAt: "2026-11-19T08:00:00+09:00" }),
      block(11, "incomplete", 0),
      block(13, "incomplete", 30),
    ],
    now
  );
  assert.equal(
    buildReportSummary(s, "이번 주"),
    "이번 주 계획의 50%를 했어요. 틀어진 공부 1개를 다시 배치해서 1개를 해냈어요. 가장 많이 밀린 과목: 확률통계"
  );
  assert.equal(buildReportSummary(computeStudyStats([], now), "이번 주"), "이번 주 아직 끝난 공부 일정이 없어요.");
});

test("학기 이름은 모든 화면에서 같은 규칙이고, 직접 정한 이름이 우선이다", () => {
  const { semesterProgressLabel } = require("../src/lib/supabase/report.ts");
  const { effectiveSemesterLabel } = require("../src/lib/supabase/semesters.ts");
  // 8월 말 개강 — 리포트가 "1학기"로 보여주던 경우
  const fall = { startDate: "2026-08-31", endDate: "2026-12-18" };
  assert.equal(effectiveSemesterLabel(fall), "2026년 2학기");
  assert.match(semesterProgressLabel(fall), /^2026년 2학기 · \d+일째$/);
  assert.equal(effectiveSemesterLabel({ startDate: "2026-02-26" }), "2026년 1학기");
  const named = { ...fall, customLabel: "2026 가을" };
  assert.equal(effectiveSemesterLabel(named), "2026 가을");
  assert.match(semesterProgressLabel(named), /^2026 가을 · \d+일째$/);
});

test("과목별: 아직 안 온 계획은 '남은 계획'으로 세고, 과목 없는 공부는 이름을 붙인다", () => {
  const future = (extra) => ({
    startsAt: "2026-11-21T10:00:00+09:00",
    endsAt: "2026-11-21T11:30:00+09:00",
    status: "scheduled",
    actualMinutes: null,
    completionMethod: null,
    ...extra,
  });
  const s = computeStudyStats(
    [
      block(9, "completed", 50),
      future({ courseId: "c1", courseName: "확률통계" }),
      future({ courseId: "c2", courseName: "선형대수" }),
      future({ courseId: null, courseName: null, replacedByRebalance: true }), // 다시 배치로 대체된 건 남은 계획이 아니다
    ],
    now
  );
  const byName = Object.fromEntries(s.subjects.map((subject) => [subject.courseName, subject]));
  assert.equal(byName["확률통계"].remainingMinutes, 90);
  assert.equal(byName["확률통계"].studyMinutes, 50);
  assert.equal(byName["선형대수"].remainingMinutes, 90);
  assert.equal(byName["선형대수"].studyMinutes, 0);
  assert.equal(byName["과목 없는 공부"], undefined);
  // 공부한 과목이 먼저, 그다음 남은 계획이 많은 순
  assert.deepEqual(s.subjects.map((subject) => subject.courseName), ["확률통계", "선형대수"]);
});
