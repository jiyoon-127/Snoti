// 알림 타입별 문구 — 인앱 알림함(클라이언트)과 웹 푸시 발송(서버 라우트) 양쪽에서 똑같이 쓴다.
export type NotificationType =
  | "friend_request"
  | "friend_accepted"
  | "cheer"
  | "daily_reminder"
  | "today_summary";

// today_summary 전용 — 과제/시험/수업 개수를 notifications.payload에 그대로 저장해뒀다가
// 메시지를 만들 때 꺼내 쓴다(다른 타입들과 달리 내용이 사람마다/날마다 달라서 고정 문구를
// 못 쓴다).
export type TodaySummaryPayload = {
  assignmentCount: number;
  examCount: number;
  classCount: number;
};

function todaySummaryMessage(payload: TodaySummaryPayload | null): string {
  if (!payload) return "오늘 일정을 확인해보세요";
  const parts: string[] = [];
  if (payload.examCount > 0) parts.push(`시험 ${payload.examCount}개`);
  if (payload.assignmentCount > 0) parts.push(`과제 ${payload.assignmentCount}개`);
  if (payload.classCount > 0) parts.push(`수업 ${payload.classCount}개`);
  if (parts.length === 0) return "오늘은 등록된 일정이 없어요";
  return `오늘 ${parts.join(", ")} 있어요`;
}

export function notificationMessage(
  type: NotificationType,
  actorName: string | null,
  payload?: TodaySummaryPayload | null
): string {
  const name = actorName ?? "누군가";
  switch (type) {
    case "friend_request":
      return `${name}님이 친구 요청을 보냈어요`;
    case "friend_accepted":
      return `${name}님이 친구가 되었어요`;
    case "cheer":
      return `${name}님이 응원을 보냈어요`;
    case "daily_reminder":
      return "오늘 아직 집중을 시작하지 않았어요";
    case "today_summary":
      return todaySummaryMessage(payload ?? null);
  }
}
