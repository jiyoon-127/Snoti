// 알림 타입별 문구 — 인앱 알림함(클라이언트)과 웹 푸시 발송(서버 라우트) 양쪽에서 똑같이 쓴다.
export type NotificationType = "friend_request" | "friend_accepted" | "cheer" | "daily_reminder";

export function notificationMessage(type: NotificationType, actorName: string | null): string {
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
  }
}
