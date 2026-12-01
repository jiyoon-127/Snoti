// 안드로이드 "알림창에 오늘 일정 띄우기"(0052 마이그레이션) — 알림창에 계속 두는 알림 하나의 내용.
// 같은 tag로 다시 보내면 새 알림이 쌓이지 않고 내용만 바뀐다. 5분마다 계산해서 바뀌었을 때만 보낸다
// (sendStatusCards.ts). 시각을 "14:00~14:50"처럼 적어서, 일정이 시작·끝나거나 마감이 지날 때만 내용이 바뀐다.
export const STATUS_CARD_TAG = "snoti-today";

// label은 화면과 같은 표시 이름(scheduleBlockDisplayTitle / withCourseBracket)으로 만들어 넘긴다.
export type StatusCardBlock = {
  label: string;
  startsAt: string;
  endsAt: string;
};

export type StatusCardDeadline = {
  label: string;
  // 마감 시각을 모르면 그날 23:59로 본다(과제 목록과 같은 기준).
  dueAt: string;
};

export type StatusCard = { title: string; body: string };

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  });
}

// blocks·deadlines는 오늘(KST) 것만 넘긴다. 하루 종일 일정·0분짜리 마감 표시는 넘기기 전에 뺀다.
export function buildStatusCard(
  nowIso: string,
  blocks: StatusCardBlock[],
  deadlines: StatusCardDeadline[]
): StatusCard {
  const now = Date.parse(nowIso);
  const sorted = [...blocks].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const current = sorted.find((block) => Date.parse(block.startsAt) <= now && now < Date.parse(block.endsAt));
  const next = sorted.find((block) => Date.parse(block.startsAt) > now);
  const remainingDeadlines = deadlines
    .filter((deadline) => Date.parse(deadline.dueAt) > now)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));

  const nextLine = next ? `다음 ${timeLabel(next.startsAt)} · ${next.label}` : null;

  const title = current
    ? `지금 · ${current.label} (~${timeLabel(current.endsAt)})`
    : nextLine ?? "오늘 남은 일정이 없어요";

  const lines: string[] = [];
  if (current && nextLine) lines.push(nextLine);
  if (remainingDeadlines.length === 1) {
    const [deadline] = remainingDeadlines;
    lines.push(`오늘 마감 · ${deadline.label} ${timeLabel(deadline.dueAt)}`);
  } else if (remainingDeadlines.length > 1) {
    const [first] = remainingDeadlines;
    lines.push(
      `오늘 마감 ${remainingDeadlines.length}개 · ${first.label} ${timeLabel(first.dueAt)} 외 ${remainingDeadlines.length - 1}개`
    );
  }
  if (lines.length === 0 && !current && !next) lines.push("오늘 하루 수고했어요");

  return { title, body: lines.join("\n") };
}
