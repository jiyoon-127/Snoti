// 과목마다 "학기 탭 카드 색"이랑 "주별 캘린더 색"이 같아야 "이 색 = 이 과목"을 한 군데서만
// 외우면 된다 — 그래서 색 순서 자체를 여기 하나로 모아뒀다. 과목이 courses.created_at 오름차순
// (loadCourseSummaries 순서)으로 몇 번째인지로 색 인덱스를 정하고, 두 화면 다 이 인덱스를 그대로
// 각자의 팔레트(CARD_COLORS/COURSE_COLOR_PALETTE — 둘 다 같은 순서: rose/amber/emerald/violet/
// lime/orange/fuchsia)에 적용한다. 하늘색은 일부러 빠져 있다 — 개인 일정 전용 색으로
// 따로 쓰고 있어서(toneStyles.ts), 과목·정기 일정이 그 색을 받으면 구분이 안 된다. 하늘색과 비슷해
// 보이던 인디고·청록도 2026-12-02에 뺐다(그래서 8색 → 7색).
//
// 정기 일정(과외·동아리 등, routines)도 /semester 탭에서 과목 카드 뒤에 이어서 같은 팔레트를
// 쓰고 있어서(CARD_COLORS[(courses.length + index) % ...]), 여기서도 routineIdsInOrder를 과목
// 뒤에 이어 붙여 같은 규칙으로 인덱스를 매긴다 — 두 번째 인자를 생략하면 과목만 매핑된다.
export const COURSE_COLOR_COUNT = 7;

export function buildCourseColorIndexMap(
  courseIdsInOrder: string[],
  routineIdsInOrder: string[] = []
): Map<string, number> {
  const map = new Map<string, number>();
  courseIdsInOrder.forEach((id, index) => map.set(id, index % COURSE_COLOR_COUNT));
  routineIdsInOrder.forEach((id, index) =>
    map.set(id, (courseIdsInOrder.length + index) % COURSE_COLOR_COUNT)
  );
  return map;
}
