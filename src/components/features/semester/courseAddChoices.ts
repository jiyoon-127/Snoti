import { CALENDAR_CONNECT_ROUTE } from "@/lib/routes";

// 과목을 추가하는 방법들 — 홈 "시작하기" 카드와 학기 탭(과목이 없을 때, "+ 과목 추가")이 같은 목록을 쓴다.
// 강의계획서만 안내하면 더 쉬운 길(KLMS 연결, 시간표 사진)을 모른 채 막힌다는 피드백으로 셋 중 고르게 했다.
export const COURSE_ADD_CHOICES: { label: string; href: string }[] = [
  { label: "KLMS 연결", href: `${CALENDAR_CONNECT_ROUTE}#calendar-import` },
  { label: "시간표 사진", href: "/semester/timetable" },
  { label: "강의계획서", href: "/semester/upload" },
];

// 강의계획서 없이 과목을 하나씩 직접 입력 — 학기 설정 화면에서 한다.
export const MANUAL_COURSE_ROUTE = "/semester/setup";
