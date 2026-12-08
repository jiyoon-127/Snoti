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

const { normalizeIsoDate, normalizeTime, reviewSyllabusCourse, mergeRetriedFields, isOutsideSemester } = require("../src/lib/syllabus/review.ts");
const year = new Date().getFullYear();

const good = {
  courseName: "신호및시스템", professor: "김교수", midtermDate: `${year}-10-20`, finalDate: `${year}-12-15`,
  assignments: [{ title: "HW1", dueDate: `${year}-09-30` }],
  gradeWeights: { midterm: 30, final: 40, assignment: 20, other: 10 }, weightsConfident: true,
  meetings: [{ weekday: 1, startTime: "10:30", endTime: "12:00" }], meetingsConfident: true,
};

test("형식이 맞으면 그대로 두고 다시 묻지 않는다", () => {
  const { course, issues } = reviewSyllabusCourse(good);
  assert.deepEqual(issues, []);
  assert.deepEqual(course, good);
});

test("고칠 수 있는 형식은 코드가 직접 고친다(AI를 다시 부르지 않음)", () => {
  assert.equal(normalizeIsoDate(`${year}.10.2`), `${year}-10-02`);
  assert.equal(normalizeIsoDate(`${year}년 10월 20일`), `${year}-10-20`);
  assert.equal(normalizeIsoDate("10/20"), null); // 연도가 없으면 못 고친다
  assert.equal(normalizeIsoDate(`${year}-02-30`), null); // 없는 날짜
  assert.equal(normalizeIsoDate("1999-10-20"), null); // 올해와 너무 먼 연도
  assert.equal(normalizeTime("9:00"), "09:00");
  assert.equal(normalizeTime("13시 30분"), "13:30");
  assert.equal(normalizeTime("25:00"), null);
  const { course, issues } = reviewSyllabusCourse({
    ...good,
    midtermDate: `${year}.10.20`,
    gradeWeights: { midterm: 0.3, final: 0.4, assignment: 0.2, other: 0.1 },
    meetings: [{ weekday: 1, startTime: "9:00", endTime: "10:15" }, { weekday: 1, startTime: "09:00", endTime: "10:15" }],
  });
  assert.deepEqual(issues, []);
  assert.equal(course.midtermDate, `${year}-10-20`);
  assert.deepEqual(course.gradeWeights, { midterm: 30, final: 40, assignment: 20, other: 10 });
  assert.deepEqual(course.meetings, [{ weekday: 1, startTime: "09:00", endTime: "10:15" }]); // 중복은 하나로
});

test("못 고친 항목만 문제로 알려주고, 그 항목은 비워 '확인 필요'로 둔다 — 과목 전체를 버리지 않는다", () => {
  const { course, issues } = reviewSyllabusCourse({
    ...good,
    finalDate: "12/15",
    gradeWeights: { midterm: 50, final: 50, assignment: 30, other: 0 },
    meetings: [{ weekday: 7, startTime: "10:00", endTime: "11:00" }, { weekday: 3, startTime: "14:00", endTime: "13:00" }],
  });
  assert.deepEqual(issues.map((issue) => issue.field).sort(), ["finalDate", "gradeWeights", "meetings"]);
  assert.equal(course.courseName, "신호및시스템");
  assert.equal(course.midtermDate, `${year}-10-20`);
  assert.equal(course.finalDate, null);
  assert.equal(course.weightsConfident, false);
  assert.deepEqual(course.meetings, []);
  assert.equal(course.meetingsConfident, false);
});

test("다시 물어 받은 답에서는 문제였던 항목만 가져온다", () => {
  const first = reviewSyllabusCourse({ ...good, finalDate: "12/15", professor: "김교수" });
  const retried = reviewSyllabusCourse({ ...good, finalDate: `${year}-12-16`, professor: "다른 이름" });
  const merged = mergeRetriedFields(first.course, first.issues, retried.course, retried.issues);
  assert.equal(merged.finalDate, `${year}-12-16`);
  assert.equal(merged.professor, "김교수"); // 문제없던 항목은 처음 답 그대로
  // 다시 물어도 여전히 문제면 비운 채로 둔다
  const stillBad = reviewSyllabusCourse({ ...good, finalDate: "기말 주간" });
  assert.equal(mergeRetriedFields(first.course, first.issues, stillBad.course, stillBad.issues).finalDate, null);
});

test("학기 기간 밖 날짜만 경고한다", () => {
  const semester = { startDate: "2026-08-31", endDate: "2026-12-18" };
  assert.equal(isOutsideSemester("2027-10-20", semester), true); // 연도를 잘못 읽음
  assert.equal(isOutsideSemester("2026-08-30", semester), true);
  assert.equal(isOutsideSemester("2026-08-31", semester), false); // 시작일·종료일 당일은 학기 안
  assert.equal(isOutsideSemester("2026-12-18", semester), false);
  assert.equal(isOutsideSemester(null, semester), false); // 날짜 없음
  assert.equal(isOutsideSemester("2027-10-20", undefined), false); // 학기를 아직 모름
});
