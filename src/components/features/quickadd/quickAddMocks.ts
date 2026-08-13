export type SplitSession = {
  order: number;
  dateLabel: string;
  timeRangeLabel: string;
  note: string;
};

export type QuickAddReason = {
  tag: string;
  toneClass: string;
  description: string;
};

export type ParsedRequest = {
  title: string;
  transcript?: string;
  subject: string;
  type: string;
  dueLabel: string;
  preference: string;
  sessions: SplitSession[];
  reasons: QuickAddReason[];
};

const DEADLINE_TONE = "bg-rose-50 text-rose-500";
const PREFERENCE_TONE = "bg-sky-50 text-sky-500";
const CONFLICT_TONE = "bg-amber-50 text-amber-600";

export const VOICE_EXAMPLE: ParsedRequest = {
  title: "심리학 발표 준비",
  transcript:
    "심리학 발표 자료 준비 이번 주 금요일까지. 두 번 정도 나눠서 하고 싶어.",
  subject: "심리학",
  type: "과제",
  dueLabel: "5월 15일 (금)",
  preference: "쪼개서 수행",
  sessions: [
    { order: 1, dateLabel: "5/13 화", timeRangeLabel: "16:00 — 17:00", note: "1차 · 자료 조사" },
    { order: 2, dateLabel: "5/14 목", timeRangeLabel: "15:00 — 16:00", note: "2차 · 자료 정리 + 슬라이드" },
  ],
  reasons: [
    { tag: "마감", toneClass: DEADLINE_TONE, description: "D-2라 2회로 분산" },
    { tag: "선호", toneClass: PREFERENCE_TONE, description: "쪼개서 하기 선호" },
    { tag: "충돌", toneClass: CONFLICT_TONE, description: "빈 시간만 활용" },
  ],
};

export const PHOTO_EXAMPLE: ParsedRequest = {
  title: "경제학 과제",
  subject: "경제학",
  type: "과제",
  dueLabel: "5월 20일 (화)",
  preference: "한 번에 수행",
  sessions: [
    { order: 1, dateLabel: "5/16 토", timeRangeLabel: "10:00 — 12:00", note: "한 번에 몰아서 처리" },
  ],
  reasons: [
    { tag: "마감", toneClass: DEADLINE_TONE, description: "D-9로 여유 있음" },
    { tag: "선호", toneClass: PREFERENCE_TONE, description: "한 번에 하기 선호" },
    { tag: "충돌", toneClass: CONFLICT_TONE, description: "주말 빈 시간 활용" },
  ],
};

export function buildManualRequest({
  subject,
  dueLabel,
  splitCount,
}: {
  subject: string;
  dueLabel: string;
  splitCount: number;
}): ParsedRequest {
  const baseDates = ["5/13 화", "5/14 목", "5/15 금", "5/16 토"];
  const sessions: SplitSession[] = Array.from({ length: splitCount }).map(
    (_, index) => ({
      order: index + 1,
      dateLabel: baseDates[index % baseDates.length],
      timeRangeLabel: "16:00 — 17:00",
      note: `${index + 1}차`,
    })
  );

  return {
    title: subject || "직접 입력한 일정",
    subject: subject || "직접 입력",
    type: "과제",
    dueLabel: dueLabel || "마감일 미정",
    preference: splitCount > 1 ? "쪼개서 수행" : "한 번에 수행",
    sessions,
    reasons: [
      { tag: "마감", toneClass: DEADLINE_TONE, description: `${dueLabel || "마감일"} 기준 배치` },
      {
        tag: "선호",
        toneClass: PREFERENCE_TONE,
        description: splitCount > 1 ? "쪼개서 하기 선호" : "한 번에 하기 선호",
      },
      { tag: "충돌", toneClass: CONFLICT_TONE, description: "빈 시간만 활용" },
    ],
  };
}
