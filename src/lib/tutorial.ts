// 설명이 길면 읽지 않고 넘겨서, 단계마다 한두 문장으로 줄였다(2026-12-02). 핵심 흐름 순서:
// 과목 넣기 → 과제 추가 → 주간 캘린더·연동 → 집중. 홈(오늘 할 일)과 리포트는 화면만 봐도 알 수 있어서 뺐다.
export const TUTORIAL_STEPS = [
  {
    target: "semester",
    title: "학기 준비는 여기서 시작해요",
    description: "학기 탭에서 KLMS 연결, 시간표 사진, 강의계획서 중 편한 방법으로 과목을 넣어요. KLMS를 연결하면 과제 마감도 알아서 들어와요.",
  },
  {
    target: "quick-add",
    title: "새 과제나 약속은 + 버튼으로",
    description: "말·사진·글로 빠르게 추가해요. 과제는 마감 전까지 공부 시간을 나눠 잡아 줘요.",
  },
  {
    target: "calendar",
    title: "한 주 일정은 캘린더 탭에서",
    description: "자동으로 잡힌 공부 시간을 보고 옮길 수 있어요. 위쪽 ‘연동’에서 KLMS·Google 캘린더를 가져오거나 내보내요.",
  },
  {
    target: "focus",
    title: "계획을 실제 공부로 이어가요",
    description: "공부 일정을 누르거나 ‘바로 집중하기’로 시작하고, 끝나면 한 일을 기록해요. 이 안내는 설정에서 다시 볼 수 있어요.",
  },
] as const;

export type TutorialStep = (typeof TUTORIAL_STEPS)[number];

const REPLAY_KEY = "snoti:tutorial:replay";
const dismissedInMemory = new Set<string>();
let replayInMemory = false;

export function tutorialStorageKey(userId: string) {
  return `snoti:tutorial:v1:${userId}`;
}

export function hasSeenTutorial(userId: string) {
  if (dismissedInMemory.has(userId)) return true;
  try {
    return window.localStorage.getItem(tutorialStorageKey(userId)) === "done";
  } catch {
    return false;
  }
}

export function dismissTutorial(userId: string) {
  dismissedInMemory.add(userId);
  try {
    window.localStorage.setItem(tutorialStorageKey(userId), "done");
  } catch {
    // 저장소가 차단돼도 현재 앱을 사용하는 동안에는 다시 띄우지 않는다.
  }
}

export function requestTutorialReplay() {
  replayInMemory = true;
  try {
    window.sessionStorage.setItem(REPLAY_KEY, "1");
  } catch {
    // 같은 탭의 화면 이동은 메모리 플래그로도 처리할 수 있다.
  }
}

export function consumeTutorialReplay() {
  let requested = replayInMemory;
  replayInMemory = false;
  try {
    requested = window.sessionStorage.getItem(REPLAY_KEY) === "1" || requested;
    window.sessionStorage.removeItem(REPLAY_KEY);
  } catch {
    // 브라우저 저장소를 사용할 수 없어도 안내 자체는 계속 동작한다.
  }
  return requested;
}
