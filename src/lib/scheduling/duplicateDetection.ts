// 캘린더에서 새로 가져온 일정이, 이미 등록해둔 과제와 같은 걸 가리키는지 추측한다.
// 완벽하게 맞힐 수는 없어서(제목 표기가 소스마다 다름) 있을 법한 후보만 골라내고,
// 최종 판단은 항상 사용자가 직접 하게 한다 — 그래서 과하게 의심스러워도(오탐) 크게 문제되지 않는다.

function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function extractNumbers(title: string): string[] {
  return title.match(/\d+/g) ?? [];
}

// 제목만 보고 "같은 과제일 가능성"을 판단한다. 한쪽이 다른 쪽을 포함하거나("과제3" ⊂ "2주차 과제3"),
// 둘 다 같은 번호를 담고 있으면("과제3" / "Homework #3") 같은 과제로 추정한다.
function looksLikeSameAssignmentTitle(importedTitle: string, assignmentTitle: string): boolean {
  const normImported = normalizeTitle(importedTitle);
  const normAssignment = normalizeTitle(assignmentTitle);
  if (!normImported || !normAssignment) return false;
  if (normImported.includes(normAssignment) || normAssignment.includes(normImported)) return true;

  const importedNumbers = extractNumbers(importedTitle);
  const assignmentNumbers = extractNumbers(assignmentTitle);
  return importedNumbers.length > 0 && importedNumbers.some((number) => assignmentNumbers.includes(number));
}

const DUPLICATE_DATE_WINDOW_MS = 24 * 60 * 60 * 1000; // 마감일이 하루 넘게 차이 나면 다른 과제로 본다

export type AssignmentCandidate = {
  id: string;
  title: string;
  dueDate: string; // "YYYY-MM-DD"
};

// 날짜(KST 기준)가 과제 마감일과 하루 이내로 가깝고, 제목도 비슷해 보이는 과제가 있으면 그 id를 돌려준다.
export function findDuplicateAssignmentId(
  event: { summary: string; dtend: string },
  candidates: AssignmentCandidate[]
): string | null {
  const eventKstDate = new Date(new Date(event.dtend).getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const eventDateMs = new Date(`${eventKstDate}T00:00:00Z`).getTime();

  for (const candidate of candidates) {
    const dueDateMs = new Date(`${candidate.dueDate}T00:00:00Z`).getTime();
    if (Math.abs(dueDateMs - eventDateMs) > DUPLICATE_DATE_WINDOW_MS) continue;
    if (looksLikeSameAssignmentTitle(event.summary, candidate.title)) {
      return candidate.id;
    }
  }

  return null;
}
