/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// 수강 기록: 과목을 어느 학기에 넣을지(semesterIdForCourse) 테스트.
//   node --test scripts/test-transcript-semester.cjs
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
const { semesterIdForCourse } = require("../src/lib/supabase/transcript.ts");

const spring = { id: "spring", start_date: "2026-03-02", end_date: "2026-06-19" };
const fall = { id: "fall", start_date: "2026-09-01", end_date: "2026-12-18" };
const semesters = [fall, spring];

test("학기 중에 등록한 과목은 그 학기", () => {
  assert.equal(semesterIdForCourse("2026-10-05T03:00:00Z", semesters), "fall");
  assert.equal(semesterIdForCourse("2026-04-01T03:00:00Z", semesters), "spring");
});

test("개강 7일 전부터는 그 학기", () => {
  assert.equal(semesterIdForCourse("2026-08-27T03:00:00Z", semesters), "fall");
});

test("개강 한참 전에 미리 등록한 과목은 그다음에 시작하는 학기(예전엔 학기 미지정)", () => {
  assert.equal(semesterIdForCourse("2026-08-01T03:00:00Z", semesters), "fall");
  assert.equal(semesterIdForCourse("2026-07-10T03:00:00Z", semesters), "fall");
  assert.equal(semesterIdForCourse("2026-01-15T03:00:00Z", semesters), "spring");
});

test("모든 학기가 끝난 뒤에 등록한 과목은 학기 미지정", () => {
  assert.equal(semesterIdForCourse("2027-01-10T03:00:00Z", semesters), null);
  assert.equal(semesterIdForCourse("2026-10-05T03:00:00Z", []), null);
});
