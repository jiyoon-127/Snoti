/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS harness compiles the existing TS modules without adding a test framework. */
// 가져온 일정 등록 드롭다운의 기본값(과제/중간고사/기말고사) 테스트: node --test scripts/test-import-exam-guess.cjs
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const test = require("node:test");
const assert = require("node:assert/strict");
const { guessImportRegisterKind } = require("../src/lib/scheduling/importExamGuess.ts");

const fall = { startDate: "2026-09-01", endDate: "2026-12-18" };

test("시험 단어가 없으면 과제", () => {
  for (const title of ["HW1 제출", "Final Project", "중간 발표", "기말 보고서", "Quiz 3"]) {
    assert.equal(guessImportRegisterKind(title, "2026-10-21", fall), "assignment", title);
  }
});

test("중간·기말 단어로 고른다", () => {
  assert.equal(guessImportRegisterKind("[자료구조] 중간고사", "2026-12-10", fall), "midterm");
  assert.equal(guessImportRegisterKind("Midterm Exam", "2026-12-10", fall), "midterm");
  assert.equal(guessImportRegisterKind("기말고사", "2026-10-01", fall), "final");
  assert.equal(guessImportRegisterKind("Final Exam", "2026-10-01", fall), "final");
});

test("그냥 '시험'이면 학기 앞 절반은 중간, 뒤 절반은 기말", () => {
  assert.equal(guessImportRegisterKind("시험", "2026-10-20", fall), "midterm");
  assert.equal(guessImportRegisterKind("Exam 2", "2026-12-14", fall), "final");
  assert.equal(guessImportRegisterKind("시험", "2026-12-14", null), "midterm");
});
