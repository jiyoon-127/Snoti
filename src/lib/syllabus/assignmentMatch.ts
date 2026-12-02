import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";

// 강의계획서로 "기존 과목에 채우기"를 할 때(/semester/review), 강의계획서의 과제가 이미 있는 과제
// (예: KLMS에서 들어온 "HW1 제출")와 같은 것인지 가린다. 사용자 결정(2026-12-02):
// - 같은 날 마감이고 이름이 비슷하면 → 건너뛴다
// - 같은 날 마감인데 이름이 달라 보이면 → 추가할지 물어본다
// - 그 밖에는 → 추가한다

// 구체적인 종류부터 본다 — "Final Report"는 시험(final)이 아니라 보고서다.
const KINDS: [string, RegExp][] = [
  ["report", /report|보고서|레포트|리포트/],
  ["project", /project|프로젝트|프젝/],
  ["lab", /lab|실습|실험/],
  ["quiz", /quiz|퀴즈/],
  ["homework", /hw|homework|assignment|과제|숙제|problem ?set|\bps\b/],
  ["exam", /중간|기말|midterm|final|시험|exam/],
];

function kindOf(title: string): string | null {
  const lower = title.toLowerCase();
  return KINDS.find(([, pattern]) => pattern.test(lower))?.[0] ?? null;
}

function numbersOf(title: string): string[] {
  return (title.match(/\d+/g) ?? []).map((value) => String(Number(value)));
}

function normalize(title: string): string {
  return title.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function isSimilarAssignmentTitle(a: string, b: string): boolean {
  const left = normalize(a);
  const right = normalize(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length >= 2 && right.length >= 2 && (left.includes(right) || right.includes(left))) return true;

  const kindA = kindOf(a);
  const kindB = kindOf(b);
  const numbersA = numbersOf(a);
  const numbersB = numbersOf(b);
  if (numbersA.length > 0 && numbersB.length > 0) {
    const sharesNumber = numbersA.some((value) => numbersB.includes(value));
    // "HW1"과 "과제 1"은 같은 과제, "Lab 1"과 "HW1"은 다른 과제.
    return sharesNumber && (kindA === kindB || kindA === null || kindB === null);
  }
  // 번호가 없으면 종류가 같을 때만("Final Report"와 "기말 보고서") 같은 과제로 본다.
  return numbersA.length === 0 && numbersB.length === 0 && kindA !== null && kindA === kindB;
}

export type ExistingAssignment = { title: string; dueDate: string | null };

export type AssignmentMergePlan = {
  add: AssignmentInput[];
  skip: { incoming: AssignmentInput; existing: ExistingAssignment }[];
  ask: { incoming: AssignmentInput; existing: ExistingAssignment[] }[];
};

export function planAssignmentMerge(incoming: AssignmentInput[], existing: ExistingAssignment[]): AssignmentMergePlan {
  const plan: AssignmentMergePlan = { add: [], skip: [], ask: [] };
  for (const assignment of incoming) {
    if (assignment.title.trim() === "" && assignment.dueDate === null) continue;
    if (assignment.dueDate === null) {
      // 마감일이 없으면 이름만으로 판단한다 — 비슷한 과제가 이미 있으면 건너뛴다.
      const similar = existing.find((item) => isSimilarAssignmentTitle(item.title, assignment.title));
      if (similar) plan.skip.push({ incoming: assignment, existing: similar });
      else plan.add.push(assignment);
      continue;
    }
    const sameDay = existing.filter((item) => item.dueDate === assignment.dueDate);
    const similar = sameDay.find((item) => isSimilarAssignmentTitle(item.title, assignment.title));
    if (similar) plan.skip.push({ incoming: assignment, existing: similar });
    else if (sameDay.length > 0) plan.ask.push({ incoming: assignment, existing: sameDay });
    else plan.add.push(assignment);
  }
  return plan;
}
