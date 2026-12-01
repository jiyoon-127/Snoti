/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// Node 기본 테스트 러너와 이미 설치된 TypeScript만 사용한다(test-focus-start.cjs와 같은 방식).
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
const { eveningReminderDay, eveningReminderSendAt } = require("../src/lib/notifications/eveningReminder.ts");
const { notificationMessage, notificationUrl } = require("../src/lib/notifications/messageFor.ts");

const at = (date, hhmm) => `${date}T${hhmm}:00+09:00`;

test("수면 시간을 안 정했으면 22:30부터 30분 안에만 그날 몫을 보낸다", () => {
  assert.equal(eveningReminderDay(at("2026-12-01", "22:29"), null), null);
  assert.equal(eveningReminderDay(at("2026-12-01", "22:30"), null), "2026-12-01");
  assert.equal(eveningReminderDay(at("2026-12-01", "22:55"), null), "2026-12-01");
  assert.equal(eveningReminderDay(at("2026-12-01", "23:00"), null), null);
  assert.equal(eveningReminderDay(at("2026-12-01", "21:00"), null), null);
});

test("잠드는 시각 30분 전에 보낸다", () => {
  assert.equal(eveningReminderDay(at("2026-12-01", "23:29"), "00:00"), null);
  assert.equal(eveningReminderDay(at("2026-12-01", "22:30"), "23:00"), "2026-12-01");
  assert.equal(eveningReminderDay(at("2026-12-01", "22:29"), "23:00"), null);
});

test("자정을 넘겨 자면 다음 날 새벽에 전날 몫을 보낸다", () => {
  // 01:00 취침 → 00:30에 보내고, 다루는 하루는 전날
  assert.equal(eveningReminderDay(at("2026-12-02", "00:30"), "01:00"), "2026-12-01");
  assert.equal(eveningReminderDay(at("2026-12-02", "00:10"), "01:00"), null);
  assert.equal(eveningReminderDay(at("2026-12-01", "00:30"), "01:00"), "2026-11-30");
  // 00:00 취침 → 전날 23:30
  assert.equal(eveningReminderDay(at("2026-12-01", "23:30"), "00:00"), "2026-12-01");
  // 월말을 넘어가도 날짜가 맞다
  assert.equal(eveningReminderDay(at("2027-01-01", "01:35"), "02:00"), "2026-12-31");
});

test("남은 공부가 있으면 문구에 붙이고 다시 배치 화면으로 보낸다", () => {
  const withMissed = { streakDays: 3, missedCount: 2 };
  assert.equal(
    notificationMessage("daily_reminder", null, withMissed),
    "🔥 3일째 이어가는 중! 오늘 하나만 하면 유지돼요 · 📌 남은 공부 2개, 옮길 새 시간을 찾아드릴게요"
  );
  assert.equal(notificationUrl("daily_reminder", withMissed), "/home/missed");

  const onlyMissed = { streakDays: 0, missedCount: 1, friendCount: 2, studyReminder: false };
  assert.equal(
    notificationMessage("daily_reminder", null, onlyMissed),
    "📌 남은 공부 1개, 옮길 새 시간을 찾아드릴게요 · 👋 친구 알림 2개"
  );
});

test("남은 공부가 없으면 예전 문구와 같다", () => {
  assert.equal(notificationMessage("daily_reminder", null, { streakDays: 0 }), "오늘 아직 집중을 시작하지 않았어요");
  assert.equal(
    notificationMessage("daily_reminder", null, { streakDays: 0, friendCount: 1, studyReminder: false }),
    "👋 친구 알림 1개"
  );
  assert.equal(notificationUrl("daily_reminder", { streakDays: 2 }), "/notifications");
});

test("아침 요약: 과제로 등록할지 답 안 한 가져온 일정을 알리고 설정의 후보 목록으로 보낸다", () => {
  const payload = { assignmentCount: 1, examCount: 0, classCount: 0, importOfferCount: 3 };
  assert.equal(
    notificationMessage("today_summary", null, payload),
    "오늘 과제 1개 있어요 · 📥 가져온 일정 3개, 과제로 등록할지 확인해주세요"
  );
  assert.equal(notificationUrl("today_summary", payload), "/settings#calendar-import");
  assert.equal(notificationUrl("today_summary", { assignmentCount: 1, examCount: 0, classCount: 0 }), "/notifications");
});

test("아침 요약의 친구 알림은 전날 저녁 리마인더를 보낸 시각 이후 것만 센다", () => {
  const since = (bedtime) => new Date(eveningReminderSendAt("2026-12-01", bedtime)).toISOString();
  assert.equal(since(null), new Date(at("2026-12-01", "22:30")).toISOString());
  assert.equal(since("23:00"), new Date(at("2026-12-01", "22:30")).toISOString());
  // 자정 넘어 자면 기준은 오늘 새벽
  assert.equal(since("01:00"), new Date(at("2026-12-02", "00:30")).toISOString());
});
