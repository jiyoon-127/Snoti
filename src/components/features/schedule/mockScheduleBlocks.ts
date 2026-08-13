export type ScheduleBlockTone = "class" | "study" | "personal" | "routine";

export type ScheduleReason = {
  tag: string;
  toneClass: string;
  description: string;
};

export type ScheduleBlock = {
  id: string;
  day: number; // 0=월 ... 4=금
  time: string; // TIME_SLOTS 중 하나
  shortLabel: string; // 그리드 셀에 표시되는 축약 라벨
  tone: ScheduleBlockTone;
  title: string; // 상세 화면 제목
  dateLabel: string; // "5/14 목"
  timeRangeLabel: string; // "11:00 — 11:40"
  durationLabel: string; // "40분"
  reasons?: ScheduleReason[]; // tone === "study" 인 블록만 보유
};

export const WEEK_DAYS = [
  { label: "월", date: 11 },
  { label: "화", date: 12 },
  { label: "수", date: 13, isToday: true },
  { label: "목", date: 14 },
  { label: "금", date: 15 },
];

export const TIME_SLOTS = ["10", "11", "14", "15", "17"];

export const TONE_STYLES: Record<
  ScheduleBlockTone,
  { border: string; bg: string; text: string }
> = {
  class: { border: "border-amber-400", bg: "bg-amber-50", text: "text-amber-800" },
  study: { border: "border-sky-400", bg: "bg-sky-50", text: "text-sky-700" },
  personal: {
    border: "border-violet-400",
    bg: "bg-violet-50",
    text: "text-violet-700",
  },
  routine: {
    border: "border-emerald-400",
    bg: "bg-emerald-50",
    text: "text-emerald-800",
  },
};

const DEADLINE_TONE = "bg-rose-50 text-rose-500";
const FOCUS_TONE = "bg-sky-50 text-sky-500";
const GAP_TONE = "bg-emerald-50 text-emerald-600";

export const SCHEDULE_BLOCKS: ScheduleBlock[] = [
  {
    id: "econ-lecture-mon",
    day: 0,
    time: "10",
    shortLabel: "경제",
    tone: "class",
    title: "경제학 강의",
    dateLabel: "5/11 월",
    timeRangeLabel: "10:00 — 10:50",
    durationLabel: "50분",
  },
  {
    id: "psych-study-mon",
    day: 0,
    time: "15",
    shortLabel: "심리",
    tone: "study",
    title: "심리학 복습",
    dateLabel: "5/11 월",
    timeRangeLabel: "15:00 — 15:40",
    durationLabel: "40분",
    reasons: [
      { tag: "마감", toneClass: DEADLINE_TONE, description: "시험까지 9일 · 평가 비율 30%" },
      { tag: "집중", toneClass: FOCUS_TONE, description: "오후 집중력이 꾸준히 유지돼요" },
      { tag: "빈시간", toneClass: GAP_TONE, description: "수업 없는 오후 첫 시간이에요" },
    ],
  },
  {
    id: "ds-study-tue",
    day: 1,
    time: "11",
    shortLabel: "자료",
    tone: "study",
    title: "자료구조 복습",
    dateLabel: "5/12 화",
    timeRangeLabel: "11:00 — 11:40",
    durationLabel: "40분",
    reasons: [
      { tag: "마감", toneClass: DEADLINE_TONE, description: "과제 마감 3일 전이에요" },
      { tag: "집중", toneClass: FOCUS_TONE, description: "오전이 집중률 높음" },
      { tag: "빈시간", toneClass: GAP_TONE, description: "수업 사이 빈 40분 활용" },
    ],
  },
  {
    id: "psych-lecture-tue",
    day: 1,
    time: "14",
    shortLabel: "심리",
    tone: "class",
    title: "심리학 강의",
    dateLabel: "5/12 화",
    timeRangeLabel: "14:00 — 14:50",
    durationLabel: "50분",
  },
  {
    id: "ds-lecture-wed",
    day: 2,
    time: "10",
    shortLabel: "자료",
    tone: "class",
    title: "자료구조 강의",
    dateLabel: "5/13 수",
    timeRangeLabel: "10:00 — 10:50",
    durationLabel: "50분",
  },
  {
    id: "calc-lecture-wed",
    day: 2,
    time: "14",
    shortLabel: "미적",
    tone: "class",
    title: "미적분 강의",
    dateLabel: "5/13 수",
    timeRangeLabel: "14:00 — 14:50",
    durationLabel: "50분",
  },
  {
    id: "psych-presentation-wed",
    day: 2,
    time: "15",
    shortLabel: "발표",
    tone: "study",
    title: "심리학 발표 준비",
    dateLabel: "5/13 수",
    timeRangeLabel: "15:00 — 16:00",
    durationLabel: "1시간",
    reasons: [
      { tag: "마감", toneClass: DEADLINE_TONE, description: "발표까지 4일 남았어요" },
      { tag: "집중", toneClass: FOCUS_TONE, description: "발표 준비는 여유 있는 블록이 좋아요" },
      { tag: "빈시간", toneClass: GAP_TONE, description: "수업 직후 빈 1시간을 활용해요" },
    ],
  },
  {
    id: "dinner-wed",
    day: 2,
    time: "17",
    shortLabel: "저녁",
    tone: "personal",
    title: "저녁 약속",
    dateLabel: "5/13 수",
    timeRangeLabel: "17:00 — 18:00",
    durationLabel: "1시간",
  },
  {
    id: "econ-study-thu",
    day: 3,
    time: "11",
    shortLabel: "경제",
    tone: "study",
    title: "경제학 복습",
    dateLabel: "5/14 목",
    timeRangeLabel: "11:00 — 11:40",
    durationLabel: "40분",
    reasons: [
      { tag: "마감", toneClass: DEADLINE_TONE, description: "시험까지 5일 · 평가 비율 40% 최고" },
      { tag: "집중", toneClass: FOCUS_TONE, description: "오전이 집중률 높음" },
      { tag: "빈시간", toneClass: GAP_TONE, description: "수업 직후 빈 40분 활용" },
    ],
  },
  {
    id: "psych-lecture-thu",
    day: 3,
    time: "14",
    shortLabel: "심리",
    tone: "class",
    title: "심리학 강의",
    dateLabel: "5/14 목",
    timeRangeLabel: "14:00 — 14:50",
    durationLabel: "50분",
  },
  {
    id: "ds-study-fri",
    day: 4,
    time: "11",
    shortLabel: "자료",
    tone: "study",
    title: "자료구조 문제 풀이",
    dateLabel: "5/15 금",
    timeRangeLabel: "11:00 — 11:40",
    durationLabel: "40분",
    reasons: [
      { tag: "마감", toneClass: DEADLINE_TONE, description: "과제 마감이 임박했어요" },
      { tag: "집중", toneClass: FOCUS_TONE, description: "오전 집중 시간대예요" },
      { tag: "빈시간", toneClass: GAP_TONE, description: "공강 시간을 활용해요" },
    ],
  },
  {
    id: "calc-study-fri",
    day: 4,
    time: "15",
    shortLabel: "미적",
    tone: "study",
    title: "미적분 복습",
    dateLabel: "5/15 금",
    timeRangeLabel: "15:00 — 15:40",
    durationLabel: "40분",
    reasons: [
      { tag: "마감", toneClass: DEADLINE_TONE, description: "중간고사 대비가 필요해요" },
      { tag: "집중", toneClass: FOCUS_TONE, description: "오후에도 집중이 가능해요" },
      { tag: "빈시간", toneClass: GAP_TONE, description: "마지막 수업 이후 빈 시간이에요" },
    ],
  },
];

export function getBlockById(id: string): ScheduleBlock | undefined {
  return SCHEDULE_BLOCKS.find((block) => block.id === id);
}

export function getBlocksByDayAndTime(day: number, time: string): ScheduleBlock | undefined {
  return SCHEDULE_BLOCKS.find((block) => block.day === day && block.time === time);
}

export const STUDY_BLOCK_COUNT = SCHEDULE_BLOCKS.filter(
  (block) => block.tone === "study"
).length;

export function getStudyBlocksSorted(): ScheduleBlock[] {
  return SCHEDULE_BLOCKS.filter((block) => block.tone === "study").sort(
    (a, b) => a.day - b.day || a.time.localeCompare(b.time)
  );
}

export const TODAY_DAY_INDEX = WEEK_DAYS.findIndex((day) => day.isToday);
