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
const { computePilotMetrics } = require("../src/lib/pilot/metrics.ts");

const now = new Date("2026-11-20T12:00:00+09:00");
const users = [
  { id: "a", createdAt: "2026-11-01T10:00:00+00:00", experimentGroup: "reasons_shown" },
  { id: "b", createdAt: "2026-11-01T10:00:00+00:00", experimentGroup: "reasons_hidden" },
  { id: "c", createdAt: "2026-11-15T10:00:00+00:00", experimentGroup: "reasons_shown" }, // 2주차 아직 안 끝남
];
const block = (userId, endsAt, status) => ({ userId, endsAt, status });

test("배치 실행률은 끝난 블록만 세고, 그룹별로 나눈다", () => {
  const metrics = computePilotMetrics({
    users, visits: [], quickTasks: [], now,
    blocks: [
      block("a", "2026-11-10T01:00:00+00:00", "completed"),
      block("a", "2026-11-11T01:00:00+00:00", "incomplete"),
      block("a", "2026-12-01T01:00:00+00:00", "scheduled"), // 미래 — 제외
      block("b", "2026-11-10T01:00:00+00:00", "scheduled"), // 지났는데 처리 안 함 = 미실행
      block("zzz", "2026-11-10T01:00:00+00:00", "completed"), // 대상 아닌 사용자 — 제외
    ],
  });
  assert.deepEqual([metrics.executionRate.numerator, metrics.executionRate.denominator], [1, 3]);
  assert.equal(metrics.executionRate.byGroup.reasons_shown.rate, 0.5);
  assert.equal(metrics.executionRate.byGroup.reasons_hidden.rate, 0);
  assert.equal(metrics.reasonEffectPp, 50);
});

test("2주차 재방문율은 가입 8~14일차에 3일 이상 연 사람만 센다", () => {
  // a: 11/1 가입(KST) → 2주차 = 11/8~11/14
  const visits = [
    { userId: "a", visitDate: "2026-11-08" }, { userId: "a", visitDate: "2026-11-10" }, { userId: "a", visitDate: "2026-11-14" },
    { userId: "b", visitDate: "2026-11-07" }, { userId: "b", visitDate: "2026-11-09" }, { userId: "b", visitDate: "2026-11-15" },
    { userId: "c", visitDate: "2026-11-16" },
  ];
  const metrics = computePilotMetrics({ users, blocks: [], visits, quickTasks: [], now });
  assert.deepEqual([metrics.week2Retention.numerator, metrics.week2Retention.denominator], [1, 2]);
});

test("시작일을 주면 2주차를 가입일 대신 모두 시작일부터 센다", () => {
  // 시작일 11/5 → 2주차 = 11/12~11/18. c는 11/15 가입이지만 같은 기준으로 센다.
  const visits = [
    { userId: "a", visitDate: "2026-11-12" }, { userId: "a", visitDate: "2026-11-15" }, { userId: "a", visitDate: "2026-11-18" },
    { userId: "c", visitDate: "2026-11-16" }, { userId: "c", visitDate: "2026-11-17" }, { userId: "c", visitDate: "2026-11-18" },
    { userId: "b", visitDate: "2026-11-08" }, { userId: "b", visitDate: "2026-11-09" }, { userId: "b", visitDate: "2026-11-10" },
  ];
  const metrics = computePilotMetrics({ users, blocks: [], visits, quickTasks: [], now, cohortStart: "2026-11-05" });
  assert.deepEqual([metrics.week2Retention.numerator, metrics.week2Retention.denominator], [2, 3]);
  // 2주차가 아직 안 끝났으면 아무도 세지 않는다
  const early = computePilotMetrics({ users, blocks: [], visits, quickTasks: [], now, cohortStart: "2026-11-10" });
  assert.equal(early.week2Retention.denominator, 0);
});

test("캘린더 통합 사용률과 측정 불가 처리", () => {
  const metrics = computePilotMetrics({
    users, blocks: [], visits: [], now,
    quickTasks: [{ userId: "a", category: "course" }, { userId: "b", category: "club" }, { userId: "c", category: "other" }, { userId: "a", category: "course" }],
  });
  assert.equal(metrics.calendarIntegrationRate.rate, 0.5);
  assert.equal(metrics.executionRate.rate, null);
  assert.equal(metrics.reasonEffectPp, null);
  assert.deepEqual(metrics.groupCounts, { reasons_shown: 2, reasons_hidden: 1 });
});

const { studyWindowFromSleep, placeStudyBlocks, splitIntoSessions } = require("../src/lib/scheduling/placeStudyBlocks.ts");

test("긴 공부는 50분씩 쪼개고 남은 시간은 마지막 세션으로 둔다", () => {
  assert.deepEqual(splitIntoSessions(240), [50, 50, 50, 50, 40]);
  assert.deepEqual(splitIntoSessions(150), [50, 50, 50]);
  assert.deepEqual(splitIntoSessions(130), [50, 50, 30]);
  assert.deepEqual(splitIntoSessions(90), [90]); // 90분까지는 한 번에
});
const { clampCorrectionFactor } = require("../src/lib/supabase/durationCorrection.ts");

test("수면 시간으로 하루 탐색 범위를 정한다", () => {
  assert.deepEqual(studyWindowFromSleep(null), [480, 1380]);
  assert.deepEqual(studyWindowFromSleep({ bedtime: "23:00", wakeTime: "09:00" }), [600, 1320]);
  assert.deepEqual(studyWindowFromSleep({ bedtime: "01:00", wakeTime: "07:30" }), [510, 1410]); // 자정 넘겨 자도 23:30까지
  assert.deepEqual(studyWindowFromSleep({ bedtime: "10:00", wakeTime: "18:00" }), [1140, 1410]); // 낮에 자는 사람
  assert.deepEqual(studyWindowFromSleep({ bedtime: "22:00", wakeTime: "20:00" }), [480, 1380]); // 범위가 너무 좁으면 고정 범위
});

test("배치가 기상 1시간 후보다 일찍 잡히지 않는다", () => {
  const result = placeStudyBlocks({
    semester: { startDate: "2026-11-02", endDate: "2026-11-30" }, now: "2026-11-02T00:00:00+09:00",
    fixedBlocks: [], dailyMaxMinutes: 180, sleep: { bedtime: "00:00", wakeTime: "10:00" },
    tasks: [{ id: "t", courseId: "c", title: "t", dueDate: "2026-11-05", gradeWeight: 30, estimatedMinutes: 50 }],
  });
  assert.equal(result.placed[0].startsAt, "2026-11-02T11:00:00+09:00");
});

test("보정 계수는 0.7~1.5배로 제한한다", () => {
  assert.equal(clampCorrectionFactor(3), 1.5);
  assert.equal(clampCorrectionFactor(0.2), 0.7);
  assert.equal(clampCorrectionFactor(1.1), 1.1);
  assert.equal(clampCorrectionFactor(NaN), 1);
});

const { isExamPlanPeriod } = require("../src/lib/supabase/upcomingExam.ts");

test("시험 계획 버튼은 시험 14일 전부터 시험 주간 일요일까지만 보인다", () => {
  // 2026-12-14(월) 시험 → 기간: 11/30 ~ 12/20(일)
  const exams = ["2026-12-14"];
  assert.equal(isExamPlanPeriod(exams, "2026-11-29"), false); // 15일 전
  assert.equal(isExamPlanPeriod(exams, "2026-11-30"), true); // 14일 전
  assert.equal(isExamPlanPeriod(exams, "2026-12-18"), true); // 시험 끝난 같은 주 금요일
  assert.equal(isExamPlanPeriod(exams, "2026-12-20"), true); // 시험 주간 일요일
  assert.equal(isExamPlanPeriod(exams, "2026-12-21"), false); // 다음 주 월요일
  assert.equal(isExamPlanPeriod([], "2026-12-14"), false); // 시험 없음
  // 일요일 시험이면 그날까지
  assert.equal(isExamPlanPeriod(["2026-12-20"], "2026-12-21"), false);
});

const { sanitizeErrorMessage, summarizeDevice } = require("../src/lib/errorReporting.ts");
const { hasCurrentConsent, CONSENT_VERSION } = require("../src/lib/consent.ts");

test("오류 기록 — 이메일을 지우고 300자로 자른다", () => {
  assert.equal(sanitizeErrorMessage(new Error("user jiyoon.kim+1@kaist.ac.kr not found")), "user [이메일] not found");
  assert.equal(sanitizeErrorMessage("  여러   줄\n오류  "), "여러 줄 오류");
  const long = sanitizeErrorMessage("가".repeat(500));
  assert.equal(long.length, 300);
  assert.ok(long.endsWith("…"));
  assert.equal(sanitizeErrorMessage({ code: 500 }), '{"code":500}');
  assert.equal(sanitizeErrorMessage(""), "알 수 없는 오류");
});

test("오류 기록 — 기기는 종류만 남긴다", () => {
  assert.equal(
    summarizeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"),
    "iPhone Safari"
  );
  assert.equal(
    summarizeDevice("Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36"),
    "Android Samsung Internet"
  );
  assert.equal(
    summarizeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"),
    "Windows Chrome"
  );
});

test("동의 기록 — 현재 버전에 동의했을 때만 통과", () => {
  assert.equal(hasCurrentConsent({ privacy_consent: { version: CONSENT_VERSION, agreedAt: "2026-10-28T00:00:00Z" } }), true);
  assert.equal(hasCurrentConsent({ privacy_consent: { version: "old", agreedAt: "2026-01-01T00:00:00Z" } }), false);
  assert.equal(hasCurrentConsent({}), false);
  assert.equal(hasCurrentConsent(null), false);
});

const { computeMeasurementMetrics } = require("../src/lib/pilot/metrics.ts");
// 11/19 하루, 60분짜리 공부 블록들
const mb = (id, userId, hour, status, actualMinutes, completionMethod, originallyAiPlaced = true) => ({
  id, userId, status, actualMinutes, completionMethod, originallyAiPlaced,
  startsAt: `2026-11-19T${String(hour).padStart(2, "0")}:00:00+09:00`,
  endsAt: `2026-11-19T${String(hour + 1).padStart(2, "0")}:00:00+09:00`,
});

test("학습 이행률은 분 기준, 미기록과 미완료를 나누고 즉석 기록은 뺀다", () => {
  const { studyExecution: e } = computeMeasurementMetrics({
    blocks: [
      mb("1", "a", 9, "completed", 90, "focus"), // 더 했어도 60분까지만
      mb("2", "a", 11, "incomplete", 30, "focus"), // 30분
      mb("3", "a", 13, "completed", 60, "manual"), // 앱 없이 완료 60분
      mb("4", "a", 15, "scheduled", null, null), // 미기록
      mb("5", "a", 17, "completed", 40, "adhoc", false), // 즉석 기록 — 제외
      { ...mb("6", "a", 9, "scheduled", null, null), startsAt: "2026-11-21T09:00:00+09:00", endsAt: "2026-11-21T10:00:00+09:00" }, // 아직 안 끝남
    ],
    events: [],
    alerts: [],
    now,
  });
  assert.equal(e.plannedMinutes, 240);
  assert.equal(e.executedMinutes, 150);
  assert.equal(e.unrecordedMinutes, 60);
  assert.equal(e.recordedRate, 150 / 180);
  assert.equal(e.overallRate, 150 / 240);
  assert.equal(e.focusOnlyRate, 90 / 180);
  assert.deepEqual(e.completedByMethod, { focus: 1, manual: 1, unknown: 0 });
});

test("AI 추천 수용률: 직접 옮기기·나누기·지우기 한 블록을 빼고, 사라진 블록은 기록으로 분모에 더한다", () => {
  const { aiAcceptance: a } = computeMeasurementMetrics({
    blocks: [
      mb("1", "a", 9, "completed", 60, "focus"),
      mb("2", "a", 11, "completed", 60, "focus"),
      mb("3", "a", 13, "completed", 60, "focus"),
      mb("9", "a", 15, "completed", 60, "focus", false), // 사용자가 만든 블록 — 분모 아님
    ],
    events: [
      { userId: "a", kind: "ai_block_moved", blockId: "1", detail: {} },
      { userId: "a", kind: "ai_block_moved", blockId: "1", detail: {} }, // 같은 블록 두 번 → 한 번
      { userId: "a", kind: "ai_block_split", blockId: "gone1", detail: {} }, // 나뉘어 사라진 AI 블록
      { userId: "a", kind: "ai_block_deleted", blockId: "gone2", detail: {} },
      { userId: "a", kind: "ai_block_moved", blockId: "9", detail: {} }, // 처음엔 AI가 아니었던 블록 — 제외
    ],
    alerts: [],
    now,
  });
  assert.equal(a.denominator, 5);
  assert.equal(a.numerator, 2);
  assert.deepEqual([a.moved, a.split, a.deleted], [1, 1, 1]);
});

test("재조정 수락률은 받아들임 ÷ (받아들임 + 거절), 앱 없이 완료는 뺀다 · 알림 반응률", () => {
  const choice = (trigger, value) => ({ userId: "a", kind: "rebalance_choice", blockId: null, detail: { trigger, choice: value, count: 1 } });
  const m = computeMeasurementMetrics({
    blocks: [mb("1", "a", 9, "completed", 60, "focus"), mb("2", "a", 11, "incomplete", 0, "focus")],
    events: [choice("missed", "rebalanced"), choice("missed", "dismissed"), choice("missed", "completed"), choice("appointment", "moved_study")],
    alerts: [{ blockId: "1", outcome: "acted" }, { blockId: "x", outcome: "ignored" }, { blockId: "y", outcome: "pending" }],
    now,
  });
  assert.equal(m.rebalance.acceptance.rate, 2 / 3);
  assert.deepEqual(m.rebalance.byTrigger.missed, { rebalanced: 1, dismissed: 1, completed: 1 });
  assert.equal(m.alerts.responseRate.rate, 0.5);
  assert.equal(m.alerts.alertedBlocksRate, 1);
  assert.equal(m.alerts.notAlertedBlocksRate, 0);
});

test("외부 캘린더의 하루 종일 일정만 빈 시간 계산에서 뺀다", () => {
  const { isImportedAllDayEvent } = require("../src/lib/scheduling/placeStudyBlocks.ts");
  const allDay = { starts_at: "2026-11-16T00:00:00+09:00", ends_at: "2026-11-17T00:00:00+09:00" };
  assert.equal(isImportedAllDayEvent({ ...allDay, calendar_import_id: "imp" }), true);
  assert.equal(isImportedAllDayEvent({ ...allDay, calendar_import_id: null }), false); // 직접 만든 "하루 비우기"
  assert.equal(
    isImportedAllDayEvent({ starts_at: "2026-11-16T10:00:00+09:00", ends_at: "2026-11-16T12:00:00+09:00", calendar_import_id: "imp" }),
    false
  );
});

test("오늘 컨디션은 오늘 새로 넣는 공부 양만 은근히 바꾸고, 이미 잡힌 공부는 오늘 몫에서 뺀다", () => {
  const { conditionMultiplier, placeStudyBlocks: place } = require("../src/lib/scheduling/placeStudyBlocks.ts");
  assert.deepEqual([1, 2, 3, 4, 5, null].map(conditionMultiplier), [1.1, 1.05, 1, 0.9, 0.85, 1]);

  // 오늘 이미 공부 60분이 잡혀 있고, 하루 최대 180분. 오늘 넣을 수 있는 양: 좋음 138 · 보통 120 · 나쁨 93
  const run = (score, withTone = true) => place({
    semester: { startDate: "2026-11-02", endDate: "2026-11-30" }, now: "2026-11-16T08:00:00+09:00",
    fixedBlocks: [{ startsAt: "2026-11-16T09:00:00+09:00", endsAt: "2026-11-16T10:00:00+09:00", ...(withTone ? { tone: "study" } : {}) }],
    dailyMaxMinutes: 180, todayFatigueScore: score,
    tasks: [{ id: "t", courseId: "c", title: "t", dueDate: "2026-11-20", gradeWeight: 50, estimatedMinutes: 300 }],
  });
  const todayMinutes = (result) => result.placed
    .filter((block) => block.startsAt.startsWith("2026-11-16"))
    .reduce((sum, block) => sum + (Date.parse(block.endsAt) - Date.parse(block.startsAt)) / 60000, 0);
  assert.equal(todayMinutes(run(1)), 100); // 138분 안에서 50분 2개
  assert.equal(todayMinutes(run(3)), 100); // 120분 안에서 50분 2개
  assert.equal(todayMinutes(run(5)), 50); // 93분 안에서 50분 1개
  assert.equal(todayMinutes(run(5, false)), 150); // 일정 종류를 모르면(기존 공부 옮기기) 예전처럼 180분 안에서
});
