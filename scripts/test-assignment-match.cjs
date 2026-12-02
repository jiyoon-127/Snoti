/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// 강의계획서로 기존 과목 채우기 — 과제 겹침 판단 테스트.
//   node --test scripts/test-assignment-match.cjs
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
const { isSimilarAssignmentTitle, planAssignmentMerge } = require("../src/lib/syllabus/assignmentMatch.ts");

test("비슷한 이름: 번호가 같고 종류가 같거나 한쪽만 종류가 있으면 같은 과제", () => {
  assert.equal(isSimilarAssignmentTitle("HW1 제출", "과제 1"), true);
  assert.equal(isSimilarAssignmentTitle("Assignment #3", "숙제3"), true);
  assert.equal(isSimilarAssignmentTitle("[EE.20001] HW 02", "과제2"), true);
  assert.equal(isSimilarAssignmentTitle("Final Report", "기말 보고서"), true);
  assert.equal(isSimilarAssignmentTitle("1차 과제", "HW1"), true);
  assert.equal(isSimilarAssignmentTitle("과제 1", "과제 1 제출"), true);
});

test("다른 이름: 종류가 다르거나 번호가 다르면 다른 과제", () => {
  assert.equal(isSimilarAssignmentTitle("Lab 1", "HW1"), false);
  assert.equal(isSimilarAssignmentTitle("HW1", "HW2"), false);
  assert.equal(isSimilarAssignmentTitle("Final Report", "Final Exam"), false);
  assert.equal(isSimilarAssignmentTitle("중간 보고서", "HW3"), false);
  assert.equal(isSimilarAssignmentTitle("팀 발표", "개인 에세이"), false);
});

test("합치기 계획: 같은 날+비슷함은 건너뛰고, 같은 날+다름은 묻고, 나머지는 추가", () => {
  const existing = [
    { title: "HW1 제출", dueDate: "2026-12-10" },
    { title: "Lab 2", dueDate: "2026-12-17" },
  ];
  const plan = planAssignmentMerge(
    [
      { title: "과제 1", dueDate: "2026-12-10", dueTime: null },
      { title: "중간 보고서", dueDate: "2026-12-17", dueTime: "23:59" },
      { title: "과제 2", dueDate: "2026-12-24", dueTime: null },
      { title: "", dueDate: null, dueTime: null },
    ],
    existing
  );
  assert.deepEqual(plan.skip.map((item) => item.incoming.title), ["과제 1"]);
  assert.deepEqual(plan.ask.map((item) => item.incoming.title), ["중간 보고서"]);
  assert.deepEqual(plan.ask[0].existing.map((item) => item.title), ["Lab 2"]);
  assert.deepEqual(plan.add.map((item) => item.title), ["과제 2"]);
});

test("마감일 없는 과제는 비슷한 이름이 이미 있으면 건너뛴다", () => {
  const plan = planAssignmentMerge(
    [
      { title: "과제 1", dueDate: null, dueTime: null },
      { title: "기말 프로젝트", dueDate: null, dueTime: null },
    ],
    [{ title: "HW1", dueDate: "2026-12-10" }]
  );
  assert.deepEqual(plan.skip.map((item) => item.incoming.title), ["과제 1"]);
  assert.deepEqual(plan.add.map((item) => item.title), ["기말 프로젝트"]);
});
