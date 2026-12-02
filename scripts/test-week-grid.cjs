/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// 주별 캘린더 시간 칸 계산(weekGridLayout) 테스트 — 시간대가 달라도 같아야 한다:
//   TZ=UTC node --test scripts/test-week-grid.cjs
//   TZ=Asia/Seoul node --test scripts/test-week-grid.cjs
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
const { timeSlotsFor, hourSpanOf, segmentsAt, isAllDayBlock, allDayCoversDate, allDaySegmentsAt } = require("../src/components/features/schedule/weekGridLayout.ts");

const day = "2026-12-07";
const at = (hm) => `${day}T${hm}:00+09:00`;
const block = (id, from, to) => ({ id, startsAt: at(from), endsAt: at(to) });
const brief = (segments) => segments.map((s) => [s.block.id, s.topFraction, s.bottomFraction, s.startsHere, s.endsHere]);

test("여러 시간에 걸친 일정은 걸친 칸을 모두 채운다", () => {
  const blocks = [block("a", "14:00", "17:00")];
  assert.deepEqual(hourSpanOf(blocks[0]), { first: 14, last: 16 });
  assert.deepEqual(brief(segmentsAt(blocks, day, 14)), [["a", 0, 1, true, false]]);
  assert.deepEqual(brief(segmentsAt(blocks, day, 15)), [["a", 0, 1, false, false]]);
  assert.deepEqual(brief(segmentsAt(blocks, day, 16)), [["a", 0, 1, false, true]]);
  assert.deepEqual(segmentsAt(blocks, day, 17), []);
});

test("15분 단위는 칸 안에서 분 비율로 그린다", () => {
  assert.deepEqual(brief(segmentsAt([block("b", "14:15", "14:45")], day, 14)), [["b", 0.25, 0.75, true, true]]);
  const c = [block("c", "14:45", "15:15")];
  assert.deepEqual(brief(segmentsAt(c, day, 14)), [["c", 0.75, 1, true, false]]);
  assert.deepEqual(brief(segmentsAt(c, day, 15)), [["c", 0, 0.25, false, true]]);
});

test("한 시간 안의 짧은 일정 두 개는 둘 다 보인다", () => {
  const blocks = [block("d", "14:00", "14:15"), block("e", "14:30", "14:45")];
  assert.deepEqual(brief(segmentsAt(blocks, day, 14)), [
    ["d", 0, 0.25, true, true],
    ["e", 0.5, 0.75, true, true],
  ]);
});

test("0분짜리 마감 표시는 그 자리에 한 칸만", () => {
  assert.deepEqual(brief(segmentsAt([block("f", "23:59", "23:59")], day, 23)), [["f", 59 / 60, 59 / 60, true, true]]);
});

test("시간 범위: 기본 9~21시, 이른·늦은 일정이 있으면 넓힌다", () => {
  assert.deepEqual(timeSlotsFor([]), Array.from({ length: 13 }, (_, i) => 9 + i));
  const slots = timeSlotsFor([block("g", "07:30", "08:30"), block("h", "21:00", "23:00")]);
  assert.equal(slots[0], 7);
  assert.equal(slots.at(-1), 22);
});

test("자정을 넘기는 일정은 그날 23시 칸까지", () => {
  const late = { id: "i", startsAt: at("23:00"), endsAt: "2026-12-08T01:00:00+09:00" };
  assert.deepEqual(hourSpanOf(late), { first: 23, last: 23 });
  assert.deepEqual(brief(segmentsAt([late], day, 23)), [["i", 0, 1, true, true]]);
});

test("하루 종일 일정은 시간 칸이 아니라 종일 줄 — 걸친 날짜만, 끝나는 날(다음 날 0시)은 빼고", () => {
  const allDay = { id: "j", startsAt: "2026-12-03T00:00:00+09:00", endsAt: "2026-12-04T00:00:00+09:00" };
  assert.equal(isAllDayBlock(allDay), true);
  assert.equal(isAllDayBlock(block("k", "09:00", "18:00")), false);
  assert.equal(allDayCoversDate(allDay, "2026-12-03"), true);
  assert.equal(allDayCoversDate(allDay, "2026-12-04"), false);
  const threeDays = { id: "l", startsAt: "2026-12-03T00:00:00+09:00", endsAt: "2026-12-06T00:00:00+09:00" };
  assert.deepEqual(
    ["2026-12-02", "2026-12-03", "2026-12-05", "2026-12-06"].map((d) => allDayCoversDate(threeDays, d)),
    [false, true, true, false]
  );
});

test("진짜 하루 종일 일정은 그 주에 보이는 첫 칸부터 마지막 칸까지 이어진 막대", () => {
  const allDay = { id: "m", startsAt: "2026-12-07T00:00:00+09:00", endsAt: "2026-12-08T00:00:00+09:00" };
  const visible = [9, 10, 11, 12];
  assert.deepEqual(brief(allDaySegmentsAt([allDay], day, 9, visible)), [["m", 0, 1, true, false]]);
  assert.deepEqual(brief(allDaySegmentsAt([allDay], day, 10, visible)), [["m", 0, 1, false, false]]);
  assert.deepEqual(brief(allDaySegmentsAt([allDay], day, 12, visible)), [["m", 0, 1, false, true]]);
  assert.deepEqual(allDaySegmentsAt([allDay], "2026-12-08", 9, visible), []);
});
