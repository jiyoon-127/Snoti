import { CALENDAR_CONNECT_ROUTE } from "@/lib/routes";

// 알림 타입별 문구 — 인앱 알림함(클라이언트)과 웹 푸시 발송(서버 라우트) 양쪽에서 똑같이 쓴다.
// 응원(cheer)은 알림이 아니라 친구 탭 화면에서만 보여주기로 해서(0036 마이그레이션) 여기 없다.
export type NotificationType =
  | "friend_request"
  | "friend_accepted"
  | "daily_reminder"
  | "today_summary"
  | "focus_start";

// today_summary 전용 — 과제/시험/수업 개수를 notifications.payload에 그대로 저장해뒀다가
// 메시지를 만들 때 꺼내 쓴다(다른 타입들과 달리 내용이 사람마다/날마다 달라서 고정 문구를
// 못 쓴다). 마감 알림은 따로 보내지 않고(알림 피로도) 여기에 "내일 마감"으로 합친다.
export type TodaySummaryPayload = {
  assignmentCount: number;
  examCount: number;
  classCount: number;
  tomorrowDue?: string[];
  // 3일 안에 마감인데 공부 일정이 하나도 안 잡힌 과제 수
  unplannedCount?: number;
  // 전날 저녁 리마인더 이후 온, 아직 안 읽은 친구 알림 수 (친구 알림은 따로 푸시하지 않고 여기에 묶는다)
  friendCount?: number;
  // 가져온 캘린더(KLMS 등) 일정 중 과제로 등록할지 아직 답하지 않은 것(일주일 안) — 있으면 눌렀을 때
  // 설정의 캘린더 가져오기 칸(후보 목록)으로 간다.
  importOfferCount?: number;
};

// daily_reminder(저녁 리마인더, 잠들기 30분 전) — 어제까지 이어온 스트릭이 있으면 "오늘 하나만 하면 유지돼요"로 바꾼다.
// friendCount: 그날 아침 8시 이후 온, 아직 안 읽은 친구 알림 수.
// missedCount: 시간이 지나도록 안 한 공부 수(홈의 "못 한 공부" 카드와 같은 기준) — 있으면 눌렀을 때 다시 배치 화면으로 간다.
// studyReminder가 false면 오늘 공부는 이미 했고 친구 소식·남은 공부만 묶어 보내는 경우다.
export type DailyReminderPayload = {
  streakDays: number;
  friendCount?: number;
  missedCount?: number;
  studyReminder?: boolean;
};

// 친구 알림(요청·수락)은 오는 즉시 푸시하지 않고 아침 요약·저녁 알림에 묶어서 알린다 —
// 알림을 정해진 시간에 몰아 받은 그룹이 즉시 받은 그룹보다 집중·기분이 좋았다(Fitz et al., 2019).
export const BATCHED_PUSH_TYPES: readonly NotificationType[] = ["friend_request", "friend_accepted"];

function friendNote(friendCount: number | undefined): string | null {
  return (friendCount ?? 0) > 0 ? `👋 친구 알림 ${friendCount}개` : null;
}

// "못 했다"는 말 대신 새 시간을 찾아준다는 말로 — 하루 끝에 받는 알림이라 탓하는 느낌을 피한다.
function missedNote(missedCount: number | undefined): string | null {
  return (missedCount ?? 0) > 0 ? `📌 남은 공부 ${missedCount}개, 옮길 새 시간을 찾아드릴게요` : null;
}

function hasMissed(payload: NotificationPayload | null | undefined): boolean {
  return ((payload as DailyReminderPayload | null)?.missedCount ?? 0) > 0;
}

// focus_start(집중 시작 알림) — 누르면 그 공부의 집중 모드가 바로 열리도록 필요한 값을 담는다.
export type FocusStartPayload = {
  alertId: string;
  blockId: string;
  title: string;
  startsAt: string;
  minutes: number;
};

export type NotificationPayload = TodaySummaryPayload | DailyReminderPayload | FocusStartPayload;

function todaySummaryMessage(payload: TodaySummaryPayload | null): string {
  if (!payload) return "오늘 일정을 확인해보세요";
  const parts: string[] = [];
  if (payload.examCount > 0) parts.push(`시험 ${payload.examCount}개`);
  if (payload.assignmentCount > 0) parts.push(`과제 ${payload.assignmentCount}개`);
  if (payload.classCount > 0) parts.push(`수업 ${payload.classCount}개`);
  const tomorrowDue = payload.tomorrowDue ?? [];
  const dueNote =
    tomorrowDue.length === 0
      ? null
      : tomorrowDue.length === 1
        ? `⏰ ${tomorrowDue[0]} 내일 마감`
        : `⏰ ${tomorrowDue[0]} 외 ${tomorrowDue.length - 1}개 내일 마감`;
  const unplannedNote =
    (payload.unplannedCount ?? 0) > 0 ? `📌 공부 시간이 안 잡힌 과제 ${payload.unplannedCount}개` : null;
  const importOfferNote =
    (payload.importOfferCount ?? 0) > 0
      ? `📥 가져온 일정 ${payload.importOfferCount}개, 과제로 등록할지 확인해주세요`
      : null;
  const notes = [dueNote, unplannedNote, importOfferNote, friendNote(payload.friendCount)].filter(
    (note): note is string => note !== null
  );
  if (parts.length === 0) return notes.length > 0 ? notes.join(" · ") : "오늘은 등록된 일정이 없어요";
  return [`오늘 ${parts.join(", ")} 있어요`, ...notes].join(" · ");
}

function kstTimeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  });
}

export function notificationMessage(
  type: NotificationType,
  actorName: string | null,
  payload?: NotificationPayload | null
): string {
  const name = actorName ?? "누군가";
  switch (type) {
    case "friend_request":
      return `${name}님이 친구 요청을 보냈어요`;
    case "friend_accepted":
      return `${name}님이 친구가 되었어요`;
    case "daily_reminder": {
      const reminder = (payload as DailyReminderPayload | null) ?? { streakDays: 0 };
      const notes = [missedNote(reminder.missedCount), friendNote(reminder.friendCount)].filter(
        (note): note is string => note !== null
      );
      if (reminder.studyReminder === false) return notes.length > 0 ? notes.join(" · ") : "오늘 소식을 확인해보세요";
      const study =
        reminder.streakDays > 0
          ? `🔥 ${reminder.streakDays}일째 이어가는 중! 오늘 하나만 하면 유지돼요`
          : "오늘 아직 집중을 시작하지 않았어요";
      return [study, ...notes].join(" · ");
    }
    case "today_summary":
      return todaySummaryMessage((payload as TodaySummaryPayload | null) ?? null);
    case "focus_start": {
      const focus = payload as FocusStartPayload | null;
      return focus ? `🎯 ${kstTimeLabel(focus.startsAt)} ${focus.title} 시간이에요` : "곧 공부 시간이에요";
    }
  }
}

// 알림을 눌렀을 때 열 화면. 집중 시작 알림은 그 공부의 집중 모드로 바로 간다.
// 남은 공부가 담긴 저녁 리마인더는 다시 배치 확인 화면으로 간다.
export function notificationUrl(type: NotificationType, payload?: NotificationPayload | null): string {
  if (type === "daily_reminder" && hasMissed(payload)) return "/home/missed";
  // CalendarImportField의 CALENDAR_IMPORT_ANCHOR — 클라이언트 컴포넌트를 서버에서 불러오지 않으려고 글자로 적는다.
  if (type === "today_summary" && ((payload as TodaySummaryPayload | null)?.importOfferCount ?? 0) > 0) {
    return `${CALENDAR_CONNECT_ROUTE}#calendar-import`;
  }
  if (type === "focus_start" && payload) {
    const focus = payload as FocusStartPayload;
    const params = new URLSearchParams({
      blockId: focus.blockId,
      title: focus.title,
      minutes: String(focus.minutes),
      from: "alert",
    });
    return `/focus?${params.toString()}`;
  }
  return "/notifications";
}
