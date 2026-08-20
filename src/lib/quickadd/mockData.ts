import type { QuickTask } from "@/lib/quickadd/schema";
import { todayDateOnly } from "@/lib/scheduling/format";

// AI_MOCK_MODE가 켜져 있을 때 extractQuickTask가 대신 반환하는 가짜 결과.
function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const MOCK_QUICK_TASKS: { daysAhead: number; task: Omit<QuickTask, "dueAt"> }[] = [
  {
    daysAhead: 2,
    task: {
      title: "심리학 발표 준비",
      category: "course",
      courseNameGuess: "심리학개론",
      estimatedMinutes: 120,
      prefersSplit: true,
    },
  },
  {
    daysAhead: 5,
    task: {
      title: "동아리 정기 모임 자료 준비",
      category: "club",
      courseNameGuess: null,
      estimatedMinutes: 60,
      prefersSplit: false,
    },
  },
  {
    daysAhead: 9,
    task: {
      title: "경제학 과제",
      category: "course",
      courseNameGuess: "경제학",
      estimatedMinutes: 90,
      prefersSplit: false,
    },
  },
];

export function pickMockQuickTask(): QuickTask {
  const index = Math.floor(Math.random() * MOCK_QUICK_TASKS.length);
  const { daysAhead, task } = MOCK_QUICK_TASKS[index];
  const dueDate = addDaysIso(todayDateOnly(), daysAhead);
  return { ...task, dueAt: `${dueDate}T23:59:00+09:00` };
}
