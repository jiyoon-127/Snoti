// 집중 시작 알림 규칙 (기획안 9-f 일정 시작·집중 모드 진입 알림 + 12-c 알림 피로도).
// 공부마다 보내면 너무 많아서, "흐름이 끊긴 뒤 다시 시작해야 할 때"만 보낸다:
// - 그날 첫 공부, 또는 앞 공부가 끝나고 2시간 넘게 쉰 뒤의 공부
// - 이미 시작했거나 끝낸 공부, 수면 시간 안의 공부는 건너뜀
// - 하루 개수는 사용자가 1·2·3개 중 고른다(기본 2개 — 아침 요약·저녁 알림까지 합쳐 하루 4개를 넘지 않게,
//   Fitz et al., 2019 "하루 3번 묶음"이 가장 좋았다)
// - 연속으로 무시할 때마다 하루 1개씩 줄이고(최소 1개), 한 번이라도 반응하면 고른 개수로 돌아간다
// 보낸 알림을 5번 연속 무시하면(안 누르고, 시작 후 30분 안에 그 공부의 집중 모드도 안 열면)
// 자동으로 끈다 — 사용자가 설정에서 다시 켜기 전까지는 안 보낸다.
// Supabase 호출이 없는 순수 함수라 DB 없이 테스트할 수 있다.

import type { SleepSchedule } from "@/lib/scheduling/placeStudyBlocks";

// 크론이 5분마다 돌기 때문에, 앞으로 10분 안에 시작하는 공부를 잡으면 시작 5~10분 전에 알림이 간다.
export const FOCUS_START_LOOKAHEAD_MINUTES = 10;
export const FOCUS_START_GAP_MINUTES = 120;
export const FOCUS_START_DEFAULT_DAILY_LIMIT = 2;
export const FOCUS_START_DAILY_LIMIT_OPTIONS = [1, 2, 3] as const;
export const FOCUS_START_GRACE_MINUTES = 30;
// 3번이 아니라 5번인 이유: 반응 확률별 시뮬레이션(2주, 2만 회)에서 3번이면 60% 반응하는 사용자도 63%가
// 꺼졌다. 5번이면 거의 안 보는 사람(반응 20%)은 91% 꺼지고 대체로 반응하는 사람(60%)은 11%만 꺼진다.
// 무시가 시작되면 이미 하루 1개로 줄어 있어서, 5번 연속 무시 ≈ 4~5일 동안 하루 1개씩 받은 셈이다.
export const FOCUS_START_IGNORE_LIMIT = 5;

const MINUTE_MS = 60 * 1000;

export type FocusStudyBlock = { id: string; startsAt: string; endsAt: string; status: string };

function kstParts(iso: string): { date: string; minutes: number } {
  const shifted = new Date(Date.parse(iso) + 9 * 60 * MINUTE_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

// 취침~기상 사이인지. 자정을 넘겨 자는 경우(23:30~07:30)도 처리한다.
export function isDuringSleep(iso: string, sleep: SleepSchedule | null | undefined): boolean {
  if (!sleep?.bedtime || !sleep.wakeTime) return false;
  const minutes = kstParts(iso).minutes;
  const bed = timeToMinutes(sleep.bedtime);
  const wake = timeToMinutes(sleep.wakeTime);
  if (bed === wake) return false;
  return bed < wake ? minutes >= bed && minutes < wake : minutes >= bed || minutes < wake;
}

// 한 사용자에 대해, 지금 알림을 보낼 공부를 고른다.
// studyBlocks: 그 사용자의 공부 블록(최소한 알림 후보와 같은 날 것들) — 첫 공부·쉰 시간 판단에 쓴다.
// 과제로 등록한 가져온 마감 표시(하루 종일 0시~다음 날 0시, 또는 0분짜리)는 공부 일정(tone study)이지만 실제 공부가
// 아니다 — 알림 대상·"첫 공부/쉰 시간" 판단에서 뺀다. 안 빼면 수면 시간이 없는 사람에게 밤 12시에 알림이 갔다.
const DAY_MS = 24 * 60 * MINUTE_MS;
function isRealStudyBlock(block: { startsAt: string; endsAt: string }): boolean {
  const length = Date.parse(block.endsAt) - Date.parse(block.startsAt);
  return length > 0 && length < DAY_MS;
}

export function pickFocusStartBlocks(input: {
  now: string;
  studyBlocks: FocusStudyBlock[];
  alreadyAlertedBlockIds: Set<string>;
  alertsSentToday: number;
  // 오늘 보낼 수 있는 개수 — effectiveFocusStartDailyLimit으로 구한다.
  dailyLimit?: number;
  sleep?: SleepSchedule | null;
}): FocusStudyBlock[] {
  const now = Date.parse(input.now);
  const lookaheadEnd = now + FOCUS_START_LOOKAHEAD_MINUTES * MINUTE_MS;
  let remaining = (input.dailyLimit ?? FOCUS_START_DEFAULT_DAILY_LIMIT) - input.alertsSentToday;
  const studyBlocks = input.studyBlocks.filter(isRealStudyBlock);

  const due = studyBlocks
    .filter((block) => {
      const start = Date.parse(block.startsAt);
      return block.status === "scheduled" && start > now && start <= lookaheadEnd;
    })
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

  const picked: FocusStudyBlock[] = [];
  for (const block of due) {
    if (remaining <= 0) break;
    if (input.alreadyAlertedBlockIds.has(block.id)) continue;
    if (isDuringSleep(block.startsAt, input.sleep)) continue;

    const start = Date.parse(block.startsAt);
    const day = kstParts(block.startsAt).date;
    // 같은 날, 이 공부보다 먼저 시작하는 공부들 중 가장 늦게 끝나는 시각 = 쉬기 시작한 시각.
    const previousEnds = studyBlocks
      .filter(
        (other) =>
          other.id !== block.id && kstParts(other.startsAt).date === day && Date.parse(other.startsAt) < start
      )
      .map((other) => Date.parse(other.endsAt));
    const isFirstOfDay = previousEnds.length === 0;
    const restedMinutes = isFirstOfDay ? Infinity : (start - Math.max(...previousEnds)) / MINUTE_MS;
    if (!isFirstOfDay && restedMinutes < FOCUS_START_GAP_MINUTES) continue;

    picked.push(block);
    remaining -= 1;
  }
  return picked;
}

export type FocusStartOutcome = "pending" | "acted" | "ignored" | "void";

// 보낸 알림 하나를 판단한다. 시작 후 30분이 지나기 전에는 아직 모른다(pending).
// - 그 공부를 지웠거나 다른 시간으로 옮겼으면 판단에서 뺀다(void).
// - 집중 모드를 열었거나(알림을 눌러서든 앱에서 직접이든), 완료/미완료를 기록했으면 반응한 것(acted).
// - 아무것도 안 했으면 무시(ignored).
export function evaluateFocusStartAlert(input: {
  now: string;
  blockStartsAtWhenSent: string;
  currentBlock: { startsAt: string; status: string } | null;
  actedAt: string | null;
}): FocusStartOutcome {
  const deadline = Date.parse(input.blockStartsAtWhenSent) + FOCUS_START_GRACE_MINUTES * MINUTE_MS;
  if (Date.parse(input.now) < deadline) return "pending";
  if (!input.currentBlock) return "void";
  if (Date.parse(input.currentBlock.startsAt) !== Date.parse(input.blockStartsAtWhenSent)) return "void";
  if (input.actedAt || input.currentBlock.status !== "scheduled") return "acted";
  return "ignored";
}

// 가장 최근부터 연달아 무시한 횟수. 판단 전(pending)·판단에서 뺀(void) 알림은 건너뛴다.
export function consecutiveIgnoredCount(outcomesNewestFirst: FocusStartOutcome[]): number {
  let count = 0;
  for (const outcome of outcomesNewestFirst) {
    if (outcome === "acted") break;
    if (outcome === "ignored") count += 1;
  }
  return count;
}

// 오늘 실제로 보낼 개수 — 사용자가 고른 개수에서 연속 무시 횟수만큼 줄인다(최소 1개).
// 예: 2개를 골랐으면 1번 무시 → 1개, 5번 연속 무시 → 꺼짐(shouldAutoDisableFocusStart).
// 한 번이라도 반응하면 연속 무시가 0이 되어 고른 개수로 돌아간다.
export function effectiveFocusStartDailyLimit(chosenLimit: number, outcomesNewestFirst: FocusStartOutcome[]): number {
  return Math.max(1, chosenLimit - consecutiveIgnoredCount(outcomesNewestFirst));
}

// 최근 판단 결과들(최신순)을 보고 자동으로 끌지 정한다. 아직 판단 전(pending)이거나 판단에서 뺀(void)
// 알림은 건너뛰고, 남은 것 중 가장 최근 3개가 모두 무시면 끈다.
export function shouldAutoDisableFocusStart(outcomesNewestFirst: FocusStartOutcome[]): boolean {
  const decided = outcomesNewestFirst.filter((outcome) => outcome === "acted" || outcome === "ignored");
  if (decided.length < FOCUS_START_IGNORE_LIMIT) return false;
  return decided.slice(0, FOCUS_START_IGNORE_LIMIT).every((outcome) => outcome === "ignored");
}
