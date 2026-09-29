import { todayDateOnly } from "@/lib/scheduling/format";
import type { UpcomingAssignment } from "@/lib/supabase/upcomingAssignments";

// due_date, todayDateOnly() 둘 다 "YYYY-MM-DD" 형식의 날짜만 있는(시각 없는) 문자열이라
// UTC 자정 기준으로 빼도 시간대 오차 없이 정확히 날짜 차이가 나온다.
function formatDDay(dueDateIso: string): string {
  const today = todayDateOnly();
  const diffDays = Math.round(
    (new Date(`${dueDateIso}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
      (24 * 60 * 60 * 1000)
  );
  if (diffDays === 0) return "오늘 마감";
  if (diffDays === 1) return "내일 마감";
  return `D-${diffDays}`;
}

function formatDueDateLabel(dueDateIso: string): string {
  const [, month, day] = dueDateIso.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}

export function UpcomingAssignments({ assignments }: { assignments: UpcomingAssignment[] }) {
  if (assignments.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">다가오는 과제</p>
        <p className="px-1 text-sm text-slate-400 dark:text-slate-500">
          다가오는 과제 마감이 없어요
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">다가오는 과제</p>
      {assignments.map((assignment) => (
        <div
          key={assignment.id}
          className="flex items-center gap-3 rounded-xl border border-orange-100 dark:border-orange-500/20 bg-orange-50 dark:bg-orange-500/10 p-4"
        >
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-base font-bold text-slate-900 dark:text-slate-50">
              {assignment.title}
            </span>
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {assignment.courseName} · {formatDueDateLabel(assignment.dueDate)}
            </span>
          </div>
          <span className="shrink-0 text-sm font-bold text-orange-600 dark:text-orange-400">
            {formatDDay(assignment.dueDate)}
          </span>
        </div>
      ))}
    </div>
  );
}
