// 과목 코드 같은 명확한 식별자 없이, 사람이 쓴 텍스트(음성 인식 결과, 외부 캘린더 일정 제목 등)
// 만으로 "이게 어느 과목이에요?"를 추측할 때 공용으로 쓰는 매칭 로직 — 퀵애드(음성/사진 인식
// 결과)와 외부 캘린더 가져오기(제목에 과목 코드가 없는 Google 캘린더 등) 둘 다에서 쓴다.

// 음성 인식이 "신호및시스템"을 "신호 및 시스템"처럼 띄어 쓰거나 붙여 쓰는 걸 자주 틀려서,
// 공백을 다 지우고 비교해야 "완전 일치"가 실제로 걸린다(원래는 공백이 하나만 달라도 안 걸렸음).
export function normalizeForMatch(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

// "완전 일치" 또는 "부분 포함" 정도로 단순하게 과목명을 대조한다. text가 과목명 자체(퀵애드의
// courseNameGuess)든, 과목명을 포함한 더 긴 문장(캘린더 일정 제목 "신호및시스템 HW3 제출")이든
// 양방향 포함 검사로 둘 다 커버한다.
export function matchCourseIdByName(
  text: string | null,
  courses: { id: string; name: string }[]
): string | null {
  if (!text) return null;
  const normalizedText = normalizeForMatch(text.trim());
  if (!normalizedText) return null;

  const exact = courses.find((course) => normalizeForMatch(course.name) === normalizedText);
  if (exact) return exact.id;

  const partial = courses.find((course) => {
    const name = normalizeForMatch(course.name);
    return name.length > 0 && (name.includes(normalizedText) || normalizedText.includes(name));
  });
  return partial?.id ?? null;
}

// 일정 제목에서 "과목 줄임말일 가능성이 가장 큰 부분"을 뽑아낸다. 한국 캘린더 일정은 보통
// "신시 HW3 제출"처럼 줄임말/과목명이 제목 맨 앞에 오는 관습이 있어서, 첫 단어를 후보로 쓴다 —
// 사용자가 이걸 보고 직접 과목을 골라 확인해줘야만 실제로 학습되므로(calendar_import_title_aliases),
// 완벽히 맞을 필요 없이 "물어볼 거리"만 되면 충분하다.
export function extractTitleAliasToken(title: string): string | null {
  const firstWord = title.trim().split(/\s+/)[0] ?? "";
  const cleaned = firstWord.replace(/^[[(:.-]+/, "").replace(/[\])・:,.-]+$/, "");
  return normalizeForMatch(cleaned) || null;
}

// 사용자가 전에 "이 줄임말 = 이 과목"이라고 확인해준 것들(aliases)과 이번 제목을 대조한다.
// 줄임말이 제목 어디에든 들어있으면(꼭 맨 앞이 아니어도) 매칭되게 "포함" 검사로 본다.
export function matchCourseIdByAlias(
  text: string | null,
  aliases: Map<string, string>
): string | null {
  if (!text || aliases.size === 0) return null;
  const normalizedText = normalizeForMatch(text);
  for (const [alias, courseId] of aliases) {
    if (alias && normalizedText.includes(alias)) {
      return courseId;
    }
  }
  return null;
}
