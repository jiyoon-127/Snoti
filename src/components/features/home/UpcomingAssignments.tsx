"use client";

import { useRouter } from "next/navigation";
import { ClipboardIcon } from "@/components/ui/icons";
import { todayDateOnly } from "@/lib/scheduling/format";
import type { UpcomingAssignment } from "@/lib/supabase/upcomingAssignments";

const ASSIGNMENTS_ROUTE = "/assignments";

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

function AssignmentsHeader() {
  const router = useRouter();
  return (
    <div className="flex items-center justify-between">
      <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">다가오는 과제</p>
      <button
        type="button"
        onClick={() => router.push(ASSIGNMENTS_ROUTE)}
        aria-label="과제 모아보기"
        className="flex items-center gap-1 rounded-full bg-violet-50 dark:bg-violet-500/15 px-3 py-1.5 text-xs font-bold text-violet-600 dark:text-violet-400"
      >
        <ClipboardIcon className="h-4 w-4" />
        과제
      </button>
    </div>
  );
}

function AssignmentRow({ assignment }: { assignment: UpcomingAssignment }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => router.push(`/assignments/${assignment.id}`)}
      className="flex items-center gap-3 rounded-xl border border-violet-100 dark:border-violet-500/20 bg-violet-50 dark:bg-violet-500/10 p-4 text-left"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
          {assignment.title}
        </span>
        <span className="text-sm text-slate-500 dark:text-slate-400">
          {assignment.courseName} · {formatDueDateLabel(assignment.dueDate)}
        </span>
      </div>
      <span className="shrink-0 text-sm font-bold text-violet-600 dark:text-violet-400">
        {formatDDay(assignment.dueDate)}
      </span>
    </button>
  );
}

export function UpcomingAssignments({ assignments }: { assignments: UpcomingAssignment[] }) {
  if (assignments.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <AssignmentsHeader />
        <p className="px-1 text-sm text-slate-400 dark:text-slate-500">
          다가오는 과제 마감이 없어요
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <AssignmentsHeader />
      {assignments.map((assignment) => (
        <AssignmentRow key={assignment.id} assignment={assignment} />
      ))}
    </div>
  );
}
