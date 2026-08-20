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
