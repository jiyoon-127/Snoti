// 과목마다 "학기 탭 카드 색"이랑 "주별 캘린더 색"이 같아야 "이 색 = 이 과목"을 한 군데서만
// 외우면 된다 — 그래서 색 순서 자체를 여기 하나로 모아뒀다. 과목이 courses.created_at 오름차순
// (loadCourseSummaries 순서)으로 몇 번째인지로 색 인덱스를 정하고, 두 화면 다 이 인덱스를 그대로
// 각자의 팔레트(CARD_COLORS/COURSE_COLOR_PALETTE — 둘 다 같은 순서: rose/amber/emerald/violet/
// sky/orange/teal/fuchsia)에 적용한다.
export const COURSE_COLOR_COUNT = 8;

export function buildCourseColorIndexMap(courseIdsInOrder: string[]): Map<string, number> {
  const map = new Map<string, number>();
  courseIdsInOrder.forEach((id, index) => map.set(id, index % COURSE_COLOR_COUNT));
  return map;
}
