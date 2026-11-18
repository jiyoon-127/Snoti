// 규칙 기반 AI 자동 배치 로직 (기획안 6장/9장 기준).
// Supabase 호출은 전혀 하지 않는 순수 함수라서, 입력만 만들면 DB 없이도 테스트할 수 있다.
//
// 배치 우선순위:
// 1) 마감일이 가까운 과제/시험 먼저
// 2) 같은 마감일이면 평가 비율(중요도)이 높은 과목 먼저
// 3) 이미 확정된 일정(수업 등)과 절대 겹치지 않게, 빈 시간에만 배치
// 4) 긴 학습량은 하루에 몰아넣지 않고 여러 세션(약 50분 단위)으로 쪼갬
// 5) 하루 총 학습 배치량이 dailyMaxMinutes를 넘지 않게 다음 날로 넘김
// 6) 선호 시간대(preferredWindows)가 있으면 그 시간대를 먼저 훑고, 못 채우면 전체 범위로 확장
//    (전체 범위 = 수면 시간을 입력했으면 "기상 1시간 후~취침 1시간 전", 아니면 08:00~23:00)
// 7) 오늘 컨디션(todayFatigueScore)에 따라 "오늘 새로 넣는 공부"의 상한만 살짝 조정 (다른 날은 그대로)

import { IMPORTANCE_WEIGHTS, MIN_INITIAL_ALLOCATION_RATIO, STUDY_UTILIZATION_RATIO, type ExamSettings, type StudyFeedback } from "./examConfig";

export type PlacementTask = {
  id: string; // assignments 테이블의 실제 id — schedule_blocks.assignment_id로 그대로 저장된다
  courseId: string;
  title: string;
  dueDate: string; // ISO 날짜 (YYYY-MM-DD)
  gradeWeight: number; // 0~100, 이 과제가 속한 과목의 평가 비율
  estimatedMinutes: number; // 필요한 총 학습 시간
  deadlineAt?: string; // 시험 시각. 모르면 시험 당일 00:00으로 제한한다.
  sessionMinutes?: number;
  excludedDates?: string[];
};

// 선호 학습 시간대 하나. weekday가 null이면 "매일" 적용된다 (0=일 ... 6=토).
export type PreferredWindow = {
  weekday: number | null;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
};

export type PlacementInput = {
  semester: { startDate: string; endDate: string };
  fixedBlocks: { startsAt: string; endsAt: string; tone?: string }[]; // 이미 확정된 수업/개인 일정
  tasks: PlacementTask[];
  dailyMaxMinutes: number; // 하루 최대 학습 배치량
  today?: string; // 테스트에서 날짜를 고정하고 싶을 때만 지정. 생략하면 한국 시간 기준 오늘.
  preferredWindows?: PreferredWindow[]; // 등록해둔 선호 학습 시간대 — 있으면 이 시간대를 먼저 탐색
  todayFatigueScore?: number | null; // 오늘 컨디션 체크(1 쌩쌩 ~ 5 많이 지침). 없으면 조정하지 않는다 — conditionMultiplier
  now?: string;
  dailyLimits?: Record<string, number>; // 이미 있는 학습 시간을 제외한 추가 배치 한도
  interleaveTasks?: boolean;
  sleep?: SleepSchedule | null; // 취침/기상 시각 — 있으면 하루 탐색 범위를 사용자별로 좁힌다
};

// 사용자가 설정한 취침/기상 시각("HH:mm"). 하나라도 없으면 기존 고정 범위(08:00~23:00)를 쓴다.
export type SleepSchedule = { bedtime: string | null; wakeTime: string | null };

export type PlacementReason = {
  tag: "마감" | "중요도" | "빈시간" | "선호시간";
  description: string;
};

export type PlacedBlock = {
  taskId: string;
  courseId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  reasons: PlacementReason[];
};

export type UnplacedTask = {
  taskId: string;
  courseId: string;
  title: string;
  remainingMinutes: number; // 빈 시간이 부족해서 못 넣은 시간
};

// "AI가 실제로 뭘 계산했는지"를 숫자로 보여주기 위한 통계 (화면의 AI 작업 요약 카드에서 사용).
export type PlacementStats = {
  consideredTasks: number; // 이번에 배치를 시도한 과제/할일 개수
  candidateSlots: number; // 탐색한 빈 시간 후보 슬롯 총 개수 (busy와 안 겹치는지 확인한 횟수)
  conflictsAvoided: number; // 겹쳐서 건너뛴 슬롯 개수 (= 이미 있는 일정과 충돌 안 나게 피한 횟수)
};

export type PlacementResult = {
  placed: PlacedBlock[];
  unplaced: UnplacedTask[];
  stats: PlacementStats;
};

const SESSION_SPLIT_THRESHOLD_MINUTES = 90; // 이보다 길면 여러 세션으로 쪼갠다
const SESSION_TARGET_MINUTES = 50; // 세션 하나의 길이 (남은 시간은 마지막 세션으로)
const STUDY_WINDOW_START_MINUTES = 8 * 60; // 수면 시간을 모를 때: 하루 중 08:00부터
const STUDY_WINDOW_END_MINUTES = 23 * 60; // 23:00까지만 빈 시간을 찾는다
// 수면 시간을 알면: 기상 후 준비 시간, 취침 전 정리 시간만큼은 학습을 넣지 않는다.
const WAKE_UP_MARGIN_MINUTES = 60;
const BEDTIME_MARGIN_MINUTES = 60;
// 하루 단위(그 날짜의 0~1440분)로 빈 시간을 찾는 구조라, 자정을 넘겨 자는 사람도 그날 23:30까지만 쓴다.
const LATEST_STUDY_END_MINUTES = 23 * 60 + 30;
// 이보다 짧은 범위가 나오면(잘못 입력했거나 낮에 자는 경우 등) 수면 시간을 무시하고 고정 범위로 돌아간다.
const MIN_STUDY_WINDOW_MINUTES = 4 * 60;
const SLOT_STEP_MINUTES = 30; // 30분 단위로 빈 시간을 훑는다
// 오늘 컨디션에 따라 "오늘"의 하루 최대 공부 시간에 곱하는 값. 사용자가 알아챌 만큼 크게 바꾸지 않고
// 은근히 조절하려고 폭을 +10%~−15%로 작게 잡았다(팀이 정한 값 — 논문에서 온 수치가 아니다).
// 좋으면 조금 더, 나쁘면 조금 덜 넣는다. 이미 잡힌 공부는 건드리지 않고 새로 넣을 양만 달라진다.
const CONDITION_DAILY_MAX_MULTIPLIER: Record<number, number> = { 1: 1.1, 2: 1.05, 3: 1, 4: 0.9, 5: 0.85 };

export function conditionMultiplier(todayFatigueScore: number | null | undefined): number {
  return todayFatigueScore ? CONDITION_DAILY_MAX_MULTIPLIER[todayFatigueScore] ?? 1 : 1;
}

// 그날(KST) 이미 잡혀 있는 공부 시간(분). fixedBlocks에 tone이 있을 때만 센다.
function existingStudyMinutesOn(day: string, fixedBlocks: PlacementInput["fixedBlocks"]): number {
  const dayStart = Date.parse(`${day}T00:00:00+09:00`);
  const dayEnd = dayStart + 86400000;
  return fixedBlocks
    .filter((block) => block.tone === "study")
    .reduce(
      (sum, block) =>
        sum + Math.max(0, Math.min(dayEnd, Date.parse(block.endsAt)) - Math.max(dayStart, Date.parse(block.startsAt))) / 60000,
      0
    );
}
// 앞뒤 일정(수업/다른 학습 세션)과 최소 이만큼은 띄운다. 예전엔 10분이라 세션끼리 거의 붙어서
// 배치돼 하루가 빡빡해 보였다("사용자 피드백: 과제1 15~16시면 16~17시는 그냥 비워두고 과제2는
// 17~18시로") — 세션 사이에 눈에 띄는 빈 시간이 실제로 남도록 60분으로 늘렸다.
export const BUFFER_MINUTES = 60;
const BUFFER_MS = BUFFER_MINUTES * 60 * 1000;

// DB에서 돌려받은 timestamptz는 UTC로 정규화되어 있어(우리가 저장할 때 쓴 +09:00 표시가 남아있지 않음),
// "그 날짜"를 구할 때 문자열을 그냥 자르면 안 되고 Asia/Seoul 기준으로 다시 변환해야 한다.
function kstDateOf(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((to - from) / (24 * 60 * 60 * 1000));
}

// 요일은 시각과 무관하게 "그 날짜" 하나로 정해지므로, UTC 자정에 앵커링해도 안전하다 (0=일 ... 6=토).
function weekdayOfDay(dateIso: string): number {
  return new Date(`${dateIso}T00:00:00Z`).getUTCDay();
}

function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

// 외부 캘린더에서 가져온 하루 종일 일정(공휴일·행사·기념일 등)은 표시용으로 넣어 둔 경우가 많아서,
// 빈 시간을 찾을 때 "찬 시간"으로 보지 않는다. 사용자가 직접 만든 "하루 비우기" 약속은 일부러 비운
// 날이라 그대로 막는다(calendar_import_id가 없다).
export function isImportedAllDayEvent(block: {
  starts_at: string;
  ends_at: string;
  calendar_import_id: string | null;
}): boolean {
  return (
    block.calendar_import_id !== null &&
    Date.parse(block.ends_at) - Date.parse(block.starts_at) >= 24 * 60 * 60 * 1000
  );
}

// 한국 시간(KST, UTC+9) 고정 오프셋으로 날짜+분(0~1439)을 timestamptz 문자열로 만든다.
function toKstIso(dateIso: string, totalMinutes: number): string {
  return `${dateIso}T${minutesToTime(totalMinutes)}:00+09:00`;
}

// 하루 중 학습을 넣어도 되는 범위 [시작분, 끝분]. 수면 시간을 모르면 08:00~23:00.
// 예: 기상 07:30·취침 01:00 → 08:30~23:30, 기상 09:00·취침 23:00 → 10:00~22:00.
export function studyWindowFromSleep(sleep: SleepSchedule | null | undefined): [number, number] {
  const fallback: [number, number] = [STUDY_WINDOW_START_MINUTES, STUDY_WINDOW_END_MINUTES];
  if (!sleep?.bedtime || !sleep.wakeTime) return fallback;
  const wake = timeToMinutes(sleep.wakeTime);
  let bed = timeToMinutes(sleep.bedtime);
  // 정오 이전 취침(예: 01:00)은 "다음 날 새벽"으로 본다.
  if (bed <= 12 * 60) bed += 24 * 60;
  const start = wake + WAKE_UP_MARGIN_MINUTES;
  const end = Math.min(bed - BEDTIME_MARGIN_MINUTES, LATEST_STUDY_END_MINUTES);
  return end - start >= MIN_STUDY_WINDOW_MINUTES ? [start, end] : fallback;
}

// estimatedMinutes가 길면 50분 세션 여러 개로 쪼개고, 남은 시간은 마지막 세션 하나로 둔다.
// 예: 240분 -> [50, 50, 50, 50, 40], 150분 -> [50, 50, 50]. 예전엔 똑같이 나눠서 240분이 48분 × 5가
// 됐는데, 시간이 애매해 보인다는 피드백으로 바꿨다.
export function splitIntoSessions(totalMinutes: number): number[] {
  if (totalMinutes <= SESSION_SPLIT_THRESHOLD_MINUTES) return [totalMinutes];
  const sessions: number[] = [];
  for (let left = totalMinutes; left > 0; left -= SESSION_TARGET_MINUTES) {
    sessions.push(Math.min(SESSION_TARGET_MINUTES, left));
  }
  return sessions;
}

type BusyInterval = { day: string; start: number; end: number };

function toBusyInterval(startsAt: string, endsAt: string): BusyInterval {
  return {
    day: kstDateOf(startsAt),
    start: new Date(startsAt).getTime(),
    end: new Date(endsAt).getTime(),
  };
}

// 정확히 겹치는지뿐 아니라, 앞뒤로 BUFFER_MS만큼은 항상 비어있어야 "안 겹친다"고 본다
// (쉬는 시간/이동 시간 없이 수업이 끝나자마자 학습이 시작되는 걸 막기 위함).
function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd + BUFFER_MS && bStart - BUFFER_MS < aEnd;
}

// 그날 적용되는 선호 시간대들을 분 단위 [시작, 끝] 범위로 변환한다. 전체 탐색 범위(수면 시간 기준) 밖으로
// 나가지 않게 잘라내고, 등록된 선호 시간대가 없는 날이면 빈 배열을 돌려준다(그 날은 그냥 건너뛰게 됨).
function preferredRangesForDay(
  day: string,
  preferredWindows: PreferredWindow[],
  [windowStart, windowEnd]: [number, number]
): [number, number][] {
  const weekday = weekdayOfDay(day);
  return preferredWindows
    .filter((window) => window.weekday === null || window.weekday === weekday)
    .map((window): [number, number] => [
      Math.max(timeToMinutes(window.startTime), windowStart),
      Math.min(timeToMinutes(window.endTime), windowEnd),
    ])
    .filter(([start, end]) => start < end);
}

// 선호 시간대의 시작 시각을 보고 "아침/오후/저녁/새벽" 중 하나로 대략 이름 붙인다 (배치 이유 문구용).
function labelForWindowStart(startMinutes: number): string {
  const hour = Math.floor(startMinutes / 60);
  if (hour < 6) return "새벽";
  if (hour < 12) return "아침";
  if (hour < 18) return "오후";
  return "저녁";
}

// "직후"로 봐줄 최대 간격 — 버퍼(BUFFER_MS)만큼은 항상 띄우고 배치되니, 정확히 맞닿는 경우는
// 더 이상 없다. 버퍼 + 한 탐색 스텝(SLOT_STEP_MINUTES) 정도 차이면 "직후"로 봐도 자연스럽다.
const IMMEDIATELY_AFTER_TOLERANCE_MS = BUFFER_MS + SLOT_STEP_MINUTES * 60 * 1000;

// 배치한 빈 시간이 "수업 직후"인지 "수업 사이"인지에 따라 다른 문구를 만든다.
function describeGap(day: string, slotStart: number, slotEnd: number, busy: BusyInterval[]): string {
  const sameDay = busy.filter((interval) => interval.day === day);
  const immediatelyAfterClass = sameDay.some(
    (interval) => slotStart >= interval.end && slotStart - interval.end <= IMMEDIATELY_AFTER_TOLERANCE_MS
  );
  if (immediatelyAfterClass) return "수업 직후 빈 시간을 활용해요";

  const hasEarlier = sameDay.some((interval) => interval.end <= slotStart);
  const hasLater = sameDay.some((interval) => interval.start >= slotEnd);
  if (hasEarlier && hasLater) return "수업 사이 빈 시간을 활용해요";

  return "비어 있는 시간을 활용해요";
}

function buildReasons(
  task: PlacementTask,
  today: string,
  day: string,
  slotStart: number,
  slotEnd: number,
  busy: BusyInterval[],
  preferredWindowStartMinutes: number | null
): PlacementReason[] {
  const daysLeft = daysBetweenIso(today, task.dueDate);
  const reasons: PlacementReason[] = [
    {
      tag: "마감",
      description: `마감까지 ${daysLeft}일 남았고 평가 비율 ${task.gradeWeight}%예요`,
    },
    {
      tag: "중요도",
      description:
        task.gradeWeight >= 30
          ? `평가 비중이 ${task.gradeWeight}%로 높은 과목이에요`
          : `평가 비중 ${task.gradeWeight}%가 반영돼요`,
    },
    {
      tag: "빈시간",
      description: describeGap(day, slotStart, slotEnd, busy),
    },
  ];

  if (preferredWindowStartMinutes !== null) {
    reasons.push({
      tag: "선호시간",
      description: `평소 선호하시는 ${labelForWindowStart(preferredWindowStartMinutes)} 시간대에 배치했어요`,
    });
  }

  return reasons;
}

type FoundSlot = {
  day: string;
  slotStart: number;
  slotEnd: number;
  startsAt: string;
  endsAt: string;
  rangeStart: number;
};

// 하루씩 훑으면서(day 루프) 그 날 허용된 시간 범위들(ranges) 안에서 30분 단위로 빈 슬롯을 찾는다.
// 실제로 상태를 바꾸진 않고(부수효과 없음) 찾은 자리만 돌려준다 — 커밋은 호출부에서 한다.
function findAvailableSlot(
  sessionMinutes: number,
  searchStart: string,
  searchEnd: string,
  dailyUsedMinutes: Map<string, number>,
  dailyMaxMinutesForDay: (day: string) => number,
  busy: BusyInterval[],
  rangesForDay: (day: string) => [number, number][],
  onCandidate: () => void,
  onConflict: () => void,
  earliest: number,
  deadline: number
): FoundSlot | null {
  for (let day = searchStart; day <= searchEnd; day = addDaysIso(day, 1)) {
    const usedToday = dailyUsedMinutes.get(day) ?? 0;
    if (usedToday + sessionMinutes > dailyMaxMinutesForDay(day)) continue;

    for (const [rangeStart, rangeEnd] of rangesForDay(day)) {
      for (
        let slotStartMin = rangeStart;
        slotStartMin + sessionMinutes <= rangeEnd;
        slotStartMin += SLOT_STEP_MINUTES
      ) {
        const slotEndMin = slotStartMin + sessionMinutes;
        const startsAt = toKstIso(day, slotStartMin);
        const endsAt = toKstIso(day, slotEndMin);
        const slotStart = new Date(startsAt).getTime();
        const slotEnd = new Date(endsAt).getTime();
        if (slotStart < earliest || slotEnd > deadline) continue;

        onCandidate();
        const hasConflict = busy.some(
          (interval) => overlaps(slotStart, slotEnd, interval.start, interval.end)
        );
        if (hasConflict) {
          onConflict();
          continue;
        }

        return { day, slotStart, slotEnd, startsAt, endsAt, rangeStart };
      }
    }
  }
  return null;
}

export function placeStudyBlocks(input: PlacementInput): PlacementResult {
  // today를 now와 따로 계산하면(예: now만 넘기고 today는 안 넘긴 호출) 실제 오늘 날짜와 다른
  // now 기준 날짜가 섞여서 날짜 경계가 어긋날 수 있다 — now가 있으면 항상 그걸로 today를 구한다.
  const now = input.now ?? (input.today ? `${input.today}T00:00:00+09:00` : new Date().toISOString());
  const today = input.today ?? kstDateOf(now);
  const earliest = Date.parse(now);
  const busy: BusyInterval[] = input.fixedBlocks.map((block) =>
    toBusyInterval(block.startsAt, block.endsAt)
  );
  const dailyUsedMinutes = new Map<string, number>();
  const placed: PlacedBlock[] = [];
  // interleaveTasks가 true면 같은 작업(task)이 세션별로 큐에 여러 번 나뉘어 들어가서, 작업당
  // 한 번씩만 기록해야 할 "못 배치한 시간"이 taskId별로 쪼개져 중복 기록될 수 있다 — taskId로
  // 합산해뒀다가 마지막에 한 번씩만 내보낸다.
  const unplacedByTaskId = new Map<string, UnplacedTask>();
  let candidateSlots = 0;
  let conflictsAvoided = 0;

  // "오늘"은 컨디션에 따라 상한을 살짝 조정하고, 오늘 이미 잡힌 공부만큼 빼서 새로 넣을 양을 정한다
  // (다른 날은 그대로 dailyMaxMinutes). 이미 잡힌 공부를 세려면 fixedBlocks에 tone이 있어야 한다 —
  // 기존 공부를 옮기는 재배치는 tone도 컨디션도 넘기지 않아 예전과 같다.
  const todayMaxMinutes = Math.max(
    0,
    Math.round(input.dailyMaxMinutes * conditionMultiplier(input.todayFatigueScore)) -
      existingStudyMinutesOn(today, input.fixedBlocks)
  );
  const dailyMaxMinutesForDay = (day: string) => input.dailyLimits?.[day] ??
    (day === today ? todayMaxMinutes : input.dailyMaxMinutes);

  const studyWindow = studyWindowFromSleep(input.sleep);
  const fullDayRange: [number, number][] = [studyWindow];
  const hasPreferredWindows = (input.preferredWindows?.length ?? 0) > 0;

  // 1) 마감일 오름차순 -> 같은 마감일이면 평가 비율(중요도) 내림차순
  const sortedTasks = [...input.tasks].filter((task) => Number.isFinite(task.estimatedMinutes) && task.estimatedMinutes > 0).sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    return b.gradeWeight - a.gradeWeight;
  });

  const taskSessions = sortedTasks.map((task) => {
    const count = task.sessionMinutes ? Math.ceil(task.estimatedMinutes / task.sessionMinutes) : 0;
    return { task, sessions: count ? Array.from({ length: count }, (_, i) =>
      Math.min(task.sessionMinutes!, task.estimatedMinutes - i * task.sessionMinutes!)) : splitIntoSessions(task.estimatedMinutes) };
  });
  const queue = input.interleaveTasks
    ? Array.from({ length: Math.max(0, ...taskSessions.map((item) => item.sessions.length)) }, (_, index) =>
      taskSessions.flatMap(({ task, sessions }) => sessions[index] ? [{ task, sessions: [sessions[index]] }] : [])).flat()
    : taskSessions;
  for (const { task, sessions } of queue) {
    // 2) 긴 학습량은 여러 세션으로 분할

    // 3) 탐색 범위: 오늘(또는 학기 시작일 중 늦은 쪽)부터 마감일 전날(또는 학기 종료일 중 이른 쪽)까지.
    // 단, 마감일이 오늘이거나 내일이라 "전날까지"로는 범위가 아예 안 남는 경우(searchEnd < searchStart)엔
    // 마감일 당일까지는 허용한다 — 그렇지 않으면 마감 임박 과제가 빈 시간이 있어도 무조건 배치 실패한다.
    const searchStart = today > input.semester.startDate ? today : input.semester.startDate;
    const dueDateEve = addDaysIso(task.dueDate, -1);
    const preferredSearchEnd = dueDateEve < input.semester.endDate ? dueDateEve : input.semester.endDate;
    const searchEnd = task.deadlineAt
      ? (task.dueDate < input.semester.endDate ? task.dueDate : input.semester.endDate)
      : preferredSearchEnd >= searchStart
        ? preferredSearchEnd
        : task.dueDate < input.semester.endDate
          ? task.dueDate
          : input.semester.endDate;

    let unplacedMinutesForTask = 0;

    for (const sessionMinutes of sessions) {
      const onCandidate = () => (candidateSlots += 1);
      const onConflict = () => (conflictsAvoided += 1);

      // 6) 선호 시간대가 있으면 먼저 그 시간대들만 훑는다.
      let found: FoundSlot | null = null;
      let placedViaPreferred = false;
      if (hasPreferredWindows) {
        found = findAvailableSlot(
          sessionMinutes,
          searchStart,
          searchEnd,
          dailyUsedMinutes,
          dailyMaxMinutesForDay,
          busy,
          (day) => task.excludedDates?.includes(day) ? [] : preferredRangesForDay(day, input.preferredWindows!, studyWindow),
          onCandidate,
          onConflict,
          earliest,
          task.deadlineAt ? Date.parse(task.deadlineAt) : Infinity
        );
        placedViaPreferred = found !== null;
      }

      // 선호 시간대에서 못 찾았으면(또는 애초에 등록 안 했으면) 기존처럼 하루 전체 범위로 확장해서 다시 찾는다.
      if (!found) {
        found = findAvailableSlot(
          sessionMinutes,
          searchStart,
          searchEnd,
          dailyUsedMinutes,
          dailyMaxMinutesForDay,
          busy,
          (day) => task.excludedDates?.includes(day) ? [] : fullDayRange,
          onCandidate,
          onConflict,
          earliest,
          task.deadlineAt ? Date.parse(task.deadlineAt) : Infinity
        );
      }

      if (found) {
        placed.push({
          taskId: task.id,
          courseId: task.courseId,
          title: task.title,
          startsAt: found.startsAt,
          endsAt: found.endsAt,
          reasons: buildReasons(
            task,
            today,
            found.day,
            found.slotStart,
            found.slotEnd,
            busy,
            placedViaPreferred ? found.rangeStart : null
          ),
        });

        busy.push({ day: found.day, start: found.slotStart, end: found.slotEnd });
        dailyUsedMinutes.set(
          found.day,
          (dailyUsedMinutes.get(found.day) ?? 0) + sessionMinutes
        );
      } else {
        unplacedMinutesForTask += sessionMinutes;
      }
    }

    if (unplacedMinutesForTask > 0) {
      const existing = unplacedByTaskId.get(task.id);
      unplacedByTaskId.set(task.id, {
        taskId: task.id,
        courseId: task.courseId,
        title: task.title,
        remainingMinutes: (existing?.remainingMinutes ?? 0) + unplacedMinutesForTask,
      });
    }
  }

  return {
    placed,
    unplaced: Array.from(unplacedByTaskId.values()),
    stats: {
      consideredTasks: sortedTasks.length,
      candidateSlots,
      conflictsAvoided,
    },
  };
}

export type ExamStudyTask = PlacementTask & { settings: ExamSettings };
export type ExistingExamBlock = {
  id: string;
  taskId: string | null;
  startsAt: string;
  endsAt: string;
  tone: string;
  status: string;
  isAiPlaced: boolean;
  isLocked: boolean;
  actualMinutes?: number | null;
};

export function isMutableExamBlock(block: ExistingExamBlock, now: string): boolean {
  return block.taskId !== null && block.tone === "study" && block.isAiPlaced &&
    !block.isLocked && block.status === "scheduled" && Date.parse(block.startsAt) > Date.parse(now);
}

export function calculateExamPriority(task: ExamStudyTask, today: string): number {
  const days = daysBetweenIso(today, task.dueDate);
  const urgency = days <= 1 ? 1.45 : days === 2 ? 1.25 : days === 3 ? 1.1 : 1;
  // 중요도(성적 비중 관점)와 난이도(범위가 체감상 얼마나 힘든지)를 각각 가중치로 곱해서 둘 다
  // 반영한다 — 기본값(3)이면 가중치가 1이라, 난이도를 안 건드린 기존 계획들은 그대로 동작한다.
  return (
    IMPORTANCE_WEIGHTS[task.settings.importance - 1] *
    IMPORTANCE_WEIGHTS[task.settings.difficulty - 1] *
    task.settings.adjustment *
    urgency
  );
}

// 절대 시각으로 구간을 합쳐 차감한다. 자정을 넘는 일정/중복 일정도 한 번만 제외한다.
export function calculateAvailableStudyTime(input: PlacementInput): Record<string, number> {
  // placeStudyBlocks와 같은 이유로, now가 있으면 항상 그걸로 today를 구한다(따로 계산하지 않는다).
  const nowIso = input.now ?? (input.today ? `${input.today}T00:00:00+09:00` : new Date().toISOString());
  const today = input.today ?? kstDateOf(nowIso);
  const now = Date.parse(nowIso);
  const result: Record<string, number> = {};
  const [windowStart, windowEnd] = studyWindowFromSleep(input.sleep);
  for (let day = today > input.semester.startDate ? today : input.semester.startDate;
    day <= input.semester.endDate; day = addDaysIso(day, 1)) {
    const start = Math.max(now, Date.parse(toKstIso(day, windowStart)));
    const end = Date.parse(toKstIso(day, windowEnd));
    const busy = input.fixedBlocks.map((b) => [Math.max(start, Date.parse(b.startsAt) - BUFFER_MS), Math.min(end, Date.parse(b.endsAt) + BUFFER_MS)])
      .filter(([s, e]) => s < e).sort((a, b) => a[0] - b[0]);
    let cursor = start;
    let free = 0;
    for (const [s, e] of busy) { free += Math.max(0, s - cursor); cursor = Math.max(cursor, e); }
    free += Math.max(0, end - cursor);
    const existingStudy = existingStudyMinutesOn(day, input.fixedBlocks);
    const condition = day === today ? conditionMultiplier(input.todayFatigueScore) : 1;
    result[day] = Math.max(0, Math.floor(Math.min(free / 60000 * STUDY_UTILIZATION_RATIO,
      input.dailyMaxMinutes * condition - existingStudy)));
  }
  return result;
}

// 상한(남은 학습량)에 도달한 과목의 몫을 나머지 과목으로 돌리는 가중 배분.
export function calculateSubjectStudyAllocation(budget: number, weights: number[], caps: number[], floors = weights.map(() => 0)): number[] {
  const result = floors.map((floor, i) => Math.min(floor, caps[i]));
  const floorSum = result.reduce((a, b) => a + b, 0);
  if (floorSum > budget) return result.map((v) => v * budget / floorSum);
  let left = budget - floorSum;
  for (let iteration = 0; iteration <= weights.length && left > 0.001; iteration++) {
    const active = weights.map((_, i) => i).filter((i) => result[i] + 0.001 < caps[i]);
    const totalWeight = active.reduce((sum, i) => sum + weights[i], 0);
    if (!totalWeight) break;
    let used = 0;
    for (const i of active) { const amount = Math.min(caps[i] - result[i], left * weights[i] / totalWeight); result[i] += amount; used += amount; }
    left -= used;
  }
  return result;
}

export function planExamStudyBlocks(input: Omit<PlacementInput, "tasks" | "fixedBlocks"> & {
  tasks: ExamStudyTask[];
  existingBlocks: ExistingExamBlock[];
  feedback?: StudyFeedback;
  previousAdjustments?: Record<string, number>;
}) {
  const now = input.now ?? new Date().toISOString();
  const today = kstDateOf(now);
  const ids = new Set(input.tasks.map((t) => t.id));
  const replace = input.existingBlocks.filter((b) => ids.has(b.taskId ?? "") && isMutableExamBlock(b, now) &&
    (input.feedback?.date ? kstDateOf(b.startsAt) === input.feedback.date
      : !input.tasks.some((t) => t.id === b.taskId && t.settings.dateAdjustments[kstDateOf(b.startsAt)] !== undefined)));
  const replaceIds = new Set(replace.map((b) => b.id));
  const fixed = input.existingBlocks.filter((b) => !replaceIds.has(b.id));
  const minutes = (b: { startsAt: string; endsAt: string }) => (Date.parse(b.endsAt) - Date.parse(b.startsAt)) / 60000;
  const latest = input.tasks.map((t) => t.dueDate).sort().at(-1) ?? today;
  const semester = { startDate: input.semester.startDate, endDate: latest < input.semester.endDate ? latest : input.semester.endDate };
  const limits = calculateAvailableStudyTime({ ...input, now, today, semester, tasks: input.tasks, fixedBlocks: fixed });
  for (const day of Object.keys(limits)) {
    if (input.feedback?.date) {
      if (day !== input.feedback.date) limits[day] = 0;
    } else if (input.tasks.every((t) => t.settings.dateAdjustments[day] !== undefined)) {
      limits[day] = 0;
    }
  }
  const availableMinutes = Object.values(limits).reduce((a, b) => a + b, 0);
  const weights = input.tasks.map((t) => calculateExamPriority(t, today));
  const protectedMinutes = input.tasks.map((t) => fixed.filter((b) => b.taskId === t.id).reduce((sum, b) => sum + minutes(b), 0));
  const caps = input.tasks.map((t) => {
    const history = fixed.filter((b) => b.taskId === t.id);
    const completed = history.reduce((sum, b) => sum + (b.status === "completed" ? b.actualMinutes ?? minutes(b)
      : b.status === "incomplete" ? b.actualMinutes ?? 0 : 0), 0);
    const committed = history.filter((b) => b.status === "scheduled" && Date.parse(b.endsAt) > Date.parse(now))
      .reduce((sum, b) => sum + minutes(b), 0);
    // 사용자가 입력한 진도와 완료 기록을 중복 차감하지 않는다. 지난 미완료 일정은 학습한 것으로 세지 않는다.
    return Math.max(0, t.estimatedMinutes - Math.max(t.estimatedMinutes * t.settings.progress / 100, completed) - committed);
  });
  const oldMinutes = input.tasks.map((t) => replace.filter((b) => b.taskId === t.id).reduce((sum, b) => sum + minutes(b), 0));
  const floors = input.tasks.map((t, i) => Math.max(0, (t.settings.initialMinutes ?? 0) * MIN_INITIAL_ALLOCATION_RATIO - protectedMinutes[i]));
  let targets = calculateSubjectStudyAllocation(availableMinutes, weights, caps, floors);
  if (input.feedback) {
    const f = input.feedback;
    const affected = input.tasks.map((t) => f.courseId === null || t.courseId === f.courseId);
    targets = oldMinutes.map((n, i) => {
      const task = input.tasks[i];
      const adjustment = f.date ? task.settings.dateAdjustments[f.date] ?? 1 : task.settings.adjustment;
      const previous = input.previousAdjustments?.[task.id];
      const multiplier = previous ? adjustment / previous : f.action === "increase" ? 1 + 0.15 * f.intensity : f.action === "decrease" ? 1 - 0.1 * f.intensity : 1;
      return Math.min(caps[i], affected[i] ? Math.max(Math.min(floors[i], caps[i]), n * multiplier) : n);
    });
    let excess = targets.reduce((a, b) => a + b, 0) - availableMinutes;
    // 빈 용량을 먼저 쓰고, 모자라는 만큼만 낮은 가중치의 비대상 과목에서 가져온다.
    const donors = weights.map((_, i) => i).filter((i) => !affected[i]).sort((a, b) => weights[a] - weights[b]);
    for (const i of donors) { const take = Math.min(Math.max(0, targets[i] - floors[i]), Math.max(0, excess)); targets[i] -= take; excess -= take; }
    if (excess > 0) targets = calculateSubjectStudyAllocation(availableMinutes, weights, targets, floors.map((v, i) => Math.min(v, targets[i])));
    // 특정 날짜의 '덜 공부'는 빈 시간을 남긴다. 과목별 감소분은 다른 과목에 배분한다.
    if (f.action === "decrease" && f.courseId !== null) {
      const released = Math.max(0, oldMinutes.reduce((a, b) => a + b, 0) - targets.reduce((a, b) => a + b, 0));
      const extra = calculateSubjectStudyAllocation(released, weights, caps.map((cap, i) => affected[i] ? 0 : Math.max(0, cap - targets[i])));
      targets = targets.map((n, i) => n + extra[i]);
    }
  }
  const tasks = input.tasks.map((t, i) => ({ ...t, estimatedMinutes: Math.floor(targets[i]), sessionMinutes: t.settings.sessionMinutes,
    excludedDates: input.feedback?.date ? [] : Object.keys(t.settings.dateAdjustments),
    deadlineAt: `${t.dueDate}T${t.settings.examTime ?? "00:00"}:00+09:00` }));
  const result = placeStudyBlocks({ ...input, semester, now, today, tasks, fixedBlocks: fixed, dailyLimits: limits, interleaveTasks: true });
  for (const block of result.placed) {
    const index = input.tasks.findIndex((t) => t.id === block.taskId);
    block.reasons = block.reasons.map((reason) => reason.tag === "중요도" ? {
      tag: "중요도", description: `중요도 ${input.tasks[index].settings.importance}/5 · 피드백 ${input.tasks[index].settings.adjustment.toFixed(2)}배 · 임박도를 반영한 가중치 ${weights[index].toFixed(2)}`,
    } : reason);
  }
  return {
    ...result, availableMinutes, replaceIds: [...replaceIds],
    allocations: input.tasks.map((t, i) => {
      const plannedMinutes = result.placed.filter((b) => b.taskId === t.id).reduce((sum, b) => sum + minutes(b), 0);
      return { taskId: t.id, courseId: t.courseId, title: t.title, beforeMinutes: oldMinutes[i], plannedMinutes,
        targetMinutes: Math.floor(targets[i]), weight: weights[i], adjustment: t.settings.adjustment,
        remainingStudyMinutes: Math.max(0, Math.floor(caps[i]) - plannedMinutes),
        initialMinutes: t.settings.initialMinutes ?? plannedMinutes + protectedMinutes[i],
        shortfallMinutes: Math.max(0, Math.floor(targets[i]) - plannedMinutes) };
    }),
  };
}
