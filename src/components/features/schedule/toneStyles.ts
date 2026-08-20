import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";

type Tone = UiScheduleBlock["tone"];

// WeekGrid 그리드 셀처럼 작게 표시할 때 쓰는 스타일
export const TONE_GRID_STYLES: Record<Tone, { border: string; bg: string; text: string }> = {
  class: { border: "border-amber-400", bg: "bg-amber-50", text: "text-amber-800" },
  study: { border: "border-sky-400", bg: "bg-sky-50", text: "text-sky-700" },
  personal: { border: "border-violet-400", bg: "bg-violet-50", text: "text-violet-700" },
  routine: { border: "border-emerald-400", bg: "bg-emerald-50", text: "text-emerald-800" },
};

// TodaySchedule/DayAgenda처럼 리스트 카드로 보여줄 때 쓰는 스타일
export const TONE_CARD_STYLES: Record<Tone, { bg: string; time: string }> = {
  class: { bg: "bg-amber-50", time: "text-amber-600" },
  routine: { bg: "bg-emerald-50", time: "text-emerald-600" },
  study: { bg: "bg-sky-50", time: "text-sky-600" },
  personal: { bg: "bg-violet-50", time: "text-violet-600" },
};

export const TONE_SUBTITLES: Record<Tone, string> = {
  class: "수업",
  routine: "정기 할 일",
  study: "집중 시간",
  personal: "개인 일정",
};
