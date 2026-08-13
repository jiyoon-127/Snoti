import type { CalendarDay } from "@/components/features/semester/MonthCalendar";

const EXAM_DOT = "bg-rose-400";
const ASSIGNMENT_DOT = "bg-orange-400";

export const MAY_WEEKS: CalendarDay[][] = [
  [null, null, null, null, null, { date: 1 }, { date: 2, dotColorClass: EXAM_DOT }],
  [{ date: 3 }, { date: 4 }, { date: 5 }, { date: 6 }, { date: 7 }, { date: 8, dotColorClass: ASSIGNMENT_DOT }, { date: 9 }],
  [{ date: 10 }, { date: 11 }, { date: 12 }, { date: 13, isToday: true }, { date: 14 }, { date: 15, dotColorClass: ASSIGNMENT_DOT }, { date: 16 }],
  [{ date: 17 }, { date: 18 }, { date: 19, dotColorClass: EXAM_DOT }, { date: 20 }, { date: 21 }, { date: 22 }, { date: 23 }],
  [{ date: 24 }, { date: 25 }, { date: 26 }, { date: 27 }, { date: 28 }, { date: 29 }, { date: 30 }],
  [{ date: 31 }, null, null, null, null, null, null],
];

export const CALENDAR_LEGEND = [
  { colorClass: EXAM_DOT, label: "시험" },
  { colorClass: ASSIGNMENT_DOT, label: "과제" },
  { colorClass: "bg-sky-400", label: "프로젝트" },
];
