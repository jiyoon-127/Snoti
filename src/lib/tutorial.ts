export const TUTORIAL_STEPS = [
  {
    target: "semester",
    title: "학기 준비는 여기서 시작해요",
    description: "학기 탭에서 강의계획서를 올리거나 과목을 직접 등록해 보세요. 수업·과제·시험을 한곳에 모으면 공부 계획을 세울 준비가 끝나요.",
  },
  {
    target: "quick-add",
    title: "새 과제나 약속은 + 버튼으로",
    description: "말하거나, 사진을 올리거나, 글로 입력해 일정을 빠르게 추가해요. 과제는 예상 시간을 적으면 마감 전까지 50분씩 나눠 공부 시간을 잡아 주고, 약속과 겹치는 공부는 다른 시간으로 옮길 수 있어요.",
  },
  {
    target: "schedule",
    title: "오늘 할 일과 전체 일정을 확인해요",
    description: "오늘의 일정에서 지금 할 일과 오늘 마감인 과제를 확인하세요. 옆으로 넘기면 다가오는 과제(시험 기간엔 시험 일정)도 볼 수 있어요. 아래 캘린더 탭에서는 주간 일정과 자동으로 배치된 공부 시간을 보고 조정할 수 있어요.",
  },
  {
    target: "focus",
    title: "계획을 실제 공부로 이어가요",
    description: "공부 일정을 누르면 집중 모드가 열려요. 정해진 일정이 없어도 ‘바로 집중하기’로 시작하고, 끝난 뒤 공부한 내용을 기록할 수 있어요.",
  },
  {
    target: "report",
    title: "쌓인 공부는 리포트에서 돌아봐요",
    description: "리포트 탭에서 이번 주 공부 시간을 지난주와 비교하고, 과목별 진행 상황을 확인하세요. 위쪽 ‘친구’ 칸에서는 친구의 스트릭과 집중 상태를 보고 응원할 수 있어요. 안내는 설정에서 언제든 다시 볼 수 있어요.",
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
