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
  dueFieldLabel: string; // "마감"(과목 과제) | "날짜"(약속 등) — 카테고리에 따라 라벨 자체가 다르다
  dueLabel: string;
  preference: string;
  sessions: SplitSession[];
  reasons: QuickAddReason[];
};
