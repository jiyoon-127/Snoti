/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// 시간표 캡처 읽기 결과 정리(cleanTimetable) 테스트 — AI가 잘못 읽은 칸은 버리고 나머지는 살린다.
//   node --test scripts/test-timetable.cjs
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
process.env.GEMINI_API_KEY ??= "test";
const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanTimetable } = require("../src/lib/timetable/extract.ts");

test("제대로 읽은 시간표는 그대로", () => {
  const courses = cleanTimetable({
    courses: [
      { name: "자료구조", meetings: [{ weekday: 1, startTime: "10:30", endTime: "11:45" }, { weekday: 3, startTime: "10:30", endTime: "11:45" }] },
    ],
  });
  assert.deepEqual(courses, [
    { name: "자료구조", meetings: [{ weekday: 1, startTime: "10:30", endTime: "11:45" }, { weekday: 3, startTime: "10:30", endTime: "11:45" }] },
  ]);
});

test("잘못 읽은 칸(시각 형식·요일·끝이 시작보다 빠름)만 버린다", () => {
  const courses = cleanTimetable({
    courses: [
      {
        name: "운영체제",
        meetings: [
          { weekday: 2, startTime: "13:00", endTime: "14:15" },
          { weekday: 7, startTime: "13:00", endTime: "14:15" },
          { weekday: 4, startTime: "1pm", endTime: "14:15" },
          { weekday: 4, startTime: "15:00", endTime: "14:00" },
        ],
      },
    ],
  });
  assert.deepEqual(courses, [{ name: "운영체제", meetings: [{ weekday: 2, startTime: "13:00", endTime: "14:15" }] }]);
});

test("수업 시간이 하나도 안 남은 과목과 이름 없는 과목은 뺀다", () => {
  const courses = cleanTimetable({
    courses: [
      { name: "점심", meetings: [{ weekday: 1, startTime: "25:00", endTime: "26:00" }] },
      { name: "  ", meetings: [{ weekday: 1, startTime: "09:00", endTime: "10:00" }] },
      { name: "선형대수", meetings: [{ weekday: 5, startTime: "09:00", endTime: "10:15" }] },
    ],
  });
  assert.deepEqual(courses.map((course) => course.name), ["선형대수"]);
});

test("모양이 이상하면 빈 목록", () => {
  assert.deepEqual(cleanTimetable(null), []);
  assert.deepEqual(cleanTimetable({ courses: "없음" }), []);
});
