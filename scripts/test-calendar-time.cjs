/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// 캘린더 가져오기·내보내기의 시간 처리(하루 종일·마감 시각) 테스트. 서버(Vercel)는 세계 표준시라
// 시간대에 따라 결과가 달라지면 안 된다 — 두 시간대로 돌려본다:
//   TZ=UTC node --test scripts/test-calendar-time.cjs
//   TZ=Asia/Seoul node --test scripts/test-calendar-time.cjs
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
const { parseIcsCalendar, buildIcsCalendar } = require("../src/lib/scheduling/ics.ts");
const { assignmentDeadlineEvent, examEvent } = require("../src/lib/scheduling/calendarExportEvents.ts");

// 가져오기 범위(오늘 -7일 ~ +200일) 안에 들도록 오늘 기준 날짜를 쓴다.
function kstDate(daysFromToday) {
  return new Date(Date.now() + 9 * 3600e3 + daysFromToday * 86400e3).toISOString().slice(0, 10);
}
const compact = (date) => date.replace(/-/g, "");
const ics = (...lines) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:test", ...lines, "END:VCALENDAR"].join("\r\n");
const sameInstant = (actual, expected) => assert.equal(new Date(actual).toISOString(), new Date(expected).toISOString());

test("가져오기: 하루 종일 일정은 한국 시간 그날 0시 ~ 다음 날 0시로 저장한다", () => {
  const day = kstDate(10);
  const next = kstDate(11);
  const [event] = parseIcsCalendar(
    ics("BEGIN:VEVENT", "UID:a1", `DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(next)}`, "SUMMARY:개교기념일", "END:VEVENT")
  );
  sameInstant(event.dtstart, `${day}T00:00:00+09:00`);
  sameInstant(event.dtend, `${next}T00:00:00+09:00`);
});

test("가져오기: 반복되는 하루 종일 일정도 날짜가 밀리지 않는다", () => {
  const day = kstDate(10);
  const events = parseIcsCalendar(
    ics("BEGIN:VEVENT", "UID:r1", `DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(kstDate(11))}`, "RRULE:FREQ=WEEKLY;COUNT=2", "SUMMARY:반복", "END:VEVENT")
  );
  assert.equal(events.length, 2);
  sameInstant(events[0].dtstart, `${day}T00:00:00+09:00`);
  sameInstant(events[1].dtstart, `${kstDate(17)}T00:00:00+09:00`);
});

test("가져오기: 시각이 있는 일정은 그대로", () => {
  const day = kstDate(10);
  const [event] = parseIcsCalendar(
    ics("BEGIN:VEVENT", "UID:t1", `DTSTART:${compact(day)}T050000Z`, `DTEND:${compact(day)}T060000Z`, "SUMMARY:수업", "END:VEVENT")
  );
  sameInstant(event.dtstart, `${day}T14:00:00+09:00`);
  sameInstant(event.dtend, `${day}T15:00:00+09:00`);
});

test("가져오기: 날짜만 있는 할 일(VTODO) 마감은 한국 시간 그날 23:59", () => {
  const day = kstDate(10);
  const [event] = parseIcsCalendar(ics("BEGIN:VTODO", "UID:d1", `DUE;VALUE=DATE:${compact(day)}`, "SUMMARY:과제", "END:VTODO"));
  sameInstant(event.dtend, `${day}T23:59:00+09:00`);
});

test("내보내기: 하루 종일은 VALUE=DATE, 시각 일정은 UTC 시각으로 쓴다", () => {
  const text = buildIcsCalendar([
    { uid: "x", dtstart: "2026-12-05", dtend: "2026-12-06", summary: "종일", allDay: true },
    { uid: "y", dtstart: "2026-12-05T14:00:00+09:00", dtend: "2026-12-05T15:00:00+09:00", summary: "수업" },
  ]);
  assert.match(text, /DTSTART;VALUE=DATE:20261205\r\nDTEND;VALUE=DATE:20261206/);
  assert.match(text, /DTSTART:20261205T050000Z\r\nDTEND:20261205T060000Z/);
});

test("내보내기: 과제 마감 — 시각이 있으면 그 시각, 날짜만 있으면 하루 종일", () => {
  assert.deepEqual(
    assignmentDeadlineEvent({ id: "a", title: "과제1", courseName: "자료구조", dueDate: "2026-12-05", dueTime: "23:59:00" }),
    { uid: "assignment-a@snoti.app", dtstart: "2026-12-05T23:59:00+09:00", dtend: "2026-12-05T23:59:00+09:00", summary: "[마감] 자료구조 과제1" }
  );
  assert.deepEqual(
    assignmentDeadlineEvent({ id: "b", title: "보고서", courseName: "운영체제", dueDate: "2026-12-31", dueTime: null }),
    { uid: "assignment-b@snoti.app", dtstart: "2026-12-31", dtend: "2027-01-01", summary: "[마감] 운영체제 보고서", allDay: true }
  );
});

test("내보내기: 시험은 그날 하루 종일", () => {
  assert.deepEqual(examEvent({ courseId: "c", courseName: "자료구조", kind: "midterm", date: "2026-10-20" }), {
    uid: "exam-c-midterm@snoti.app",
    dtstart: "2026-10-20",
    dtend: "2026-10-21",
    summary: "[시험] 자료구조 중간고사",
    allDay: true,
  });
});

test("내보냈다 다시 가져와도 하루 종일 날짜가 그대로다", () => {
  const day = kstDate(10);
  const exported = buildIcsCalendar([{ uid: "z", dtstart: day, dtend: kstDate(11), summary: "종일", allDay: true }]);
  const [event] = parseIcsCalendar(exported);
  sameInstant(event.dtstart, `${day}T00:00:00+09:00`);
});

const { importedEventDeadline } = require("../src/lib/scheduling/syncCalendarImport.ts");

test("과제로 등록: 하루 종일 일정은 그날이 마감 날짜(다음 날로 밀리지 않음)이고 시각을 묻는다", () => {
  assert.deepEqual(importedEventDeadline("2026-12-05T00:00:00+09:00", "2026-12-06T00:00:00+09:00"), {
    dueDate: "2026-12-05",
    isAllDay: true,
  });
  // 여러 날짜리는 마지막 날
  assert.deepEqual(importedEventDeadline("2026-12-03T00:00:00+09:00", "2026-12-06T00:00:00+09:00"), {
    dueDate: "2026-12-05",
    isAllDay: true,
  });
  // 시각 일정은 끝나는 날, 시각을 묻지 않음
  assert.deepEqual(importedEventDeadline("2026-12-05T17:00:00+09:00", "2026-12-05T18:00:00+09:00"), {
    dueDate: "2026-12-05",
    isAllDay: false,
  });
});
