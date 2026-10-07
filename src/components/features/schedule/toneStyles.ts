import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";

type Tone = UiScheduleBlock["tone"];

// WeekGrid 그리드 셀처럼 작게 표시할 때 쓰는 스타일 — WeekGrid의 COURSE_COLOR_PALETTE(과목/정기
// 일정용)와 같은 자리에 번갈아 들어가는 폴백이라, bg 톤도 그쪽과 맞춘다(200 + 다크 500/40).
// 예전엔 bg가 50(아주 옅은 파스텔) 한 가지뿐이라 다크모드에서 다크 배경 위에 거의 흰색처럼
// 튀어 보였다 — 다크모드 전용 톤을 못 넣어서 생긴 문제.
export const TONE_GRID_STYLES: Record<Tone, { border: string; bg: string; text: string }> = {
  class: {
    border: "border-amber-400",
    bg: "bg-amber-200 dark:bg-amber-500/40",
    text: "text-amber-800 dark:text-amber-100",
  },
  study: {
    border: "border-sky-400",
    bg: "bg-sky-200 dark:bg-sky-500/40",
    text: "text-sky-700 dark:text-sky-100",
  },
  personal: {
    border: "border-sky-400",
    bg: "bg-sky-200 dark:bg-sky-500/40",
    text: "text-sky-700 dark:text-sky-100",
  },
  routine: {
    border: "border-emerald-400",
    bg: "bg-emerald-200 dark:bg-emerald-500/40",
    text: "text-emerald-800 dark:text-emerald-100",
  },
};

// TodaySchedule/DayAgenda처럼 리스트 카드로 보여줄 때 쓰는 스타일 — 같은 이유로 다크모드용
// 옅은 틴트(500/10, FatigueCheckinCard 등 다른 안내 카드들과 같은 톤)를 추가했다.
export const TONE_CARD_STYLES: Record<Tone, { bg: string; time: string }> = {
  class: { bg: "bg-amber-50 dark:bg-amber-500/10", time: "text-amber-600 dark:text-amber-400" },
  routine: { bg: "bg-emerald-50 dark:bg-emerald-500/10", time: "text-emerald-600 dark:text-emerald-400" },
  study: { bg: "bg-sky-50 dark:bg-sky-500/10", time: "text-sky-600 dark:text-sky-400" },
  personal: { bg: "bg-sky-50 dark:bg-sky-500/10", time: "text-sky-600 dark:text-sky-400" },
};

export const TONE_SUBTITLES: Record<Tone, string> = {
  class: "수업",
  routine: "정기 할 일",
  study: "집중 시간",
  personal: "개인 일정",
};
