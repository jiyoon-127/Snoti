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
const {
  pickFocusStartBlocks,
  evaluateFocusStartAlert,
  shouldAutoDisableFocusStart,
  isDuringSleep,
} = require("../src/lib/notifications/focusStart.ts");
const { notificationMessage, notificationUrl } = require("../src/lib/notifications/messageFor.ts");

const at = (hhmm, date = "2026-10-29") => `${date}T${hhmm}:00+09:00`;
const block = (id, start, end, status = "scheduled") => ({ id, startsAt: at(start), endsAt: at(end), status });
const pick = (now, studyBlocks, extra = {}) =>
  pickFocusStartBlocks({ now: at(now), studyBlocks, alreadyAlertedBlockIds: new Set(), alertsSentToday: 0, ...extra }).map((b) => b.id);

const day = [
  block("a", "14:00", "14:50"),
  block("b", "15:50", "16:40"), // 1시간 쉼 → 안 보냄
  block("c", "16:40", "17:30"), // 바로 이어짐 → 안 보냄
  block("d", "20:00", "21:00"), // 2시간 30분 쉼 → 보냄
];

test("그날 첫 공부, 2시간 넘게 쉰 뒤의 공부에만 보낸다", () => {
  assert.deepEqual(pick("13:52", day), ["a"]);
  assert.deepEqual(pick("15:42", day), []);
  assert.deepEqual(pick("16:32", day), []);
  assert.deepEqual(pick("19:52", day), ["d"]);
});

test("10분 안에 시작하는 것만, 아직 안 한 것만, 이미 보낸 건 다시 안 보낸다", () => {
  assert.deepEqual(pick("13:40", day), []); // 20분 전 — 아직
  assert.deepEqual(pick("14:00", day), []); // 이미 시작 시각
  assert.deepEqual(pick("13:52", [block("a", "14:00", "14:50", "completed")]), []);
  assert.deepEqual(pick("13:52", day, { alreadyAlertedBlockIds: new Set(["a"]) }), []);
});

test("하루 최대 2개, 수면 시간 안이면 안 보낸다", () => {
  assert.deepEqual(pick("19:52", day, { alertsSentToday: 2 }), []);
  assert.deepEqual(pick("19:52", day, { alertsSentToday: 1 }), ["d"]);
  const sleep = { bedtime: "23:30", wakeTime: "07:30" };
  assert.equal(isDuringSleep(at("06:00"), sleep), true);
  assert.equal(isDuringSleep(at("23:45"), sleep), true);
  assert.equal(isDuringSleep(at("14:00"), sleep), false);
  assert.deepEqual(pick("05:52", [block("early", "06:00", "07:00")], { sleep }), []);
});

test("시작 30분 뒤에 판단: 집중 모드를 열었거나 기록했으면 반응, 옮겼거나 지웠으면 제외", () => {
  const sent = at("14:00");
  const base = { blockStartsAtWhenSent: sent, actedAt: null };
  assert.equal(evaluateFocusStartAlert({ ...base, now: at("14:20"), currentBlock: { startsAt: sent, status: "scheduled" } }), "pending");
  assert.equal(evaluateFocusStartAlert({ ...base, now: at("14:35"), currentBlock: { startsAt: sent, status: "scheduled" } }), "ignored");
  assert.equal(evaluateFocusStartAlert({ ...base, now: at("14:35"), actedAt: at("14:05"), currentBlock: { startsAt: sent, status: "scheduled" } }), "acted");
  assert.equal(evaluateFocusStartAlert({ ...base, now: at("15:00"), currentBlock: { startsAt: sent, status: "completed" } }), "acted");
  assert.equal(evaluateFocusStartAlert({ ...base, now: at("14:35"), currentBlock: { startsAt: at("18:00"), status: "scheduled" } }), "void");
  assert.equal(evaluateFocusStartAlert({ ...base, now: at("14:35"), currentBlock: null }), "void");
});

test("판단된 최근 5개가 모두 무시면 끈다", () => {
  const five = ["ignored", "ignored", "ignored", "ignored", "ignored"];
  assert.equal(shouldAutoDisableFocusStart(five), true);
  assert.equal(shouldAutoDisableFocusStart(["ignored", "void", "ignored", "pending", "ignored", "ignored", "ignored"]), true);
  assert.equal(shouldAutoDisableFocusStart(["ignored", "ignored", "ignored", "ignored", "acted", "ignored"]), false);
  assert.equal(shouldAutoDisableFocusStart(["ignored", "ignored", "ignored"]), false); // 예전 기준(3번)으로는 껐을 경우
});

test("알림 문구와 눌렀을 때 열리는 화면", () => {
  const payload = { alertId: "x", blockId: "b1", title: "[신호및시스템] 과제", startsAt: at("14:00"), minutes: 50 };
  assert.equal(notificationMessage("focus_start", null, payload), "🎯 14:00 [신호및시스템] 과제 시간이에요");
  assert.match(notificationUrl("focus_start", payload), /^\/focus\?blockId=b1&.*from=alert/);
  assert.equal(notificationUrl("today_summary", null), "/notifications");
  assert.equal(notificationMessage("daily_reminder", null, { streakDays: 5 }), "🔥 5일째 이어가는 중! 오늘 하나만 하면 유지돼요");
  assert.equal(notificationMessage("daily_reminder", null, null), "오늘 아직 집중을 시작하지 않았어요");
  assert.equal(
    notificationMessage("today_summary", null, { assignmentCount: 0, examCount: 0, classCount: 3, tomorrowDue: ["신호및시스템 과제3", "확률 퀴즈"] }),
    "오늘 수업 3개 있어요 · ⏰ 신호및시스템 과제3 외 1개 내일 마감"
  );
});

test("연속 무시할 때마다 하루 개수를 1개씩 줄이고, 반응하면 돌아간다", () => {
  const { effectiveFocusStartDailyLimit, consecutiveIgnoredCount } = require("../src/lib/notifications/focusStart.ts");
  assert.equal(effectiveFocusStartDailyLimit(2, []), 2);
  assert.equal(effectiveFocusStartDailyLimit(2, ["ignored"]), 1);
  assert.equal(effectiveFocusStartDailyLimit(2, ["ignored", "ignored"]), 1); // 최소 1개
  assert.equal(effectiveFocusStartDailyLimit(3, ["ignored", "ignored"]), 1);
  assert.equal(effectiveFocusStartDailyLimit(3, ["ignored", "acted", "ignored"]), 2);
  assert.equal(effectiveFocusStartDailyLimit(2, ["acted", "ignored", "ignored"]), 2); // 최근에 반응 → 원래대로
  assert.equal(consecutiveIgnoredCount(["void", "ignored", "pending", "ignored", "acted"]), 2);
  assert.deepEqual(pick("19:52", day, { alertsSentToday: 1, dailyLimit: 1 }), []);
});

test("서버 전용 주소는 비밀번호가 설정되지 않았으면 거부한다", () => {
  const { isValidSecret, isCronRequest } = require("../src/lib/serverSecrets.ts");
  assert.equal(isValidSecret("abc", "abc"), true);
  assert.equal(isValidSecret("wrong", "abc"), false);
  assert.equal(isValidSecret(null, "abc"), false);
  assert.equal(isValidSecret(null, undefined), false);
  assert.equal(isValidSecret("", ""), false);
  assert.equal(isValidSecret("abc", undefined), false);

  const withAuth = (value) => new Request("http://x", { headers: value ? { authorization: value } : {} });
  const saved = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  assert.equal(isCronRequest(withAuth(null)), false);
  assert.equal(isCronRequest(withAuth("Bearer undefined")), false);
  process.env.CRON_SECRET = "s3cret";
  assert.equal(isCronRequest(withAuth("Bearer s3cret")), true);
  assert.equal(isCronRequest(withAuth("Bearer nope")), false);
  assert.equal(isCronRequest(withAuth(null)), false);
  if (saved === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = saved;
});

test("과제로 등록한 마감 표시(하루 종일·0분짜리)에는 공부 시작 알림을 보내지 않는다", () => {
  const picked = pickFocusStartBlocks({
    now: "2026-12-02T23:50:00+09:00",
    studyBlocks: [
      { id: "all-day", startsAt: "2026-12-03T00:00:00+09:00", endsAt: "2026-12-04T00:00:00+09:00", status: "scheduled" },
      { id: "zero", startsAt: "2026-12-02T23:59:00+09:00", endsAt: "2026-12-02T23:59:00+09:00", status: "scheduled" },
    ],
    alreadyAlertedBlockIds: new Set(),
    alertsSentToday: 0,
    dailyLimit: 5,
    sleep: null,
  });
  assert.deepEqual(picked, []);
});
