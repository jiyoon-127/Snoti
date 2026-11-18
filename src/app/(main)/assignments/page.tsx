"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { loadAllAssignments, type AssignmentListItem } from "@/lib/supabase/upcomingAssignments";
import { todayDateOnly } from "@/lib/scheduling/format";
import { CARD_STYLES } from "@/components/features/home/UpcomingAssignments";

// `/assignments` — 과목 상관없이 과제만 한곳에 모아보는 화면. 홈 탭 "다가오는 과제" 옆
// "과제" 버튼으로 들어온다.
const HOME_ROUTE = "/home";

function formatDDayLabel(dueDate: string | null): string {
  if (!dueDate) return "마감일 없음";
  const today = todayDateOnly();
  const diffDays = Math.round(
    (new Date(`${dueDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
      (24 * 60 * 60 * 1000)
  );
  if (diffDays === 0) return "오늘 마감";
  if (diffDays > 0) return `D-${diffDays}`;
  return `${Math.abs(diffDays)}일 지남`;
}

function formatDueDateLabel(dueDate: string | null): string {
  if (!dueDate) return "마감일 없음";
  const [, month, day] = dueDate.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}

export default function AssignmentsPage() {
  const router = useRouter();
  const [assignments, setAssignments] = useState<AssignmentListItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const result = await loadAllAssignments(supabase);
        if (!cancelled) setAssignments(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "과제를 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!loadError && assignments === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">과제</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {assignments && assignments.length === 0 && (
          <p className="px-1 text-sm text-slate-400 dark:text-slate-500">등록된 과제가 없어요</p>
        )}

        {assignments && assignments.length > 0 && (
          <div className="flex flex-col gap-2">
            {assignments.map((assignment) => {
              // 오늘 마감인 과제는 홈의 "다가오는 과제"처럼 빨간 카드로 강조한다.
              const styles = assignment.dueDate === todayDateOnly() ? CARD_STYLES.dueToday : CARD_STYLES.later;
              return (
              <button
                key={assignment.id}
                type="button"
                onClick={() => router.push(`/assignments/${assignment.id}`)}
                className={`flex items-center gap-3 rounded-xl border p-4 text-left ${styles.card}`}
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-base font-bold text-slate-900 dark:text-slate-50">
                    {assignment.title}
                  </span>
                  <span className="text-sm text-slate-500 dark:text-slate-400">
                    {assignment.courseName} · {formatDueDateLabel(assignment.dueDate)}
                  </span>
                </div>
                <span className={`shrink-0 text-sm font-bold ${styles.dDay}`}>
                  {formatDDayLabel(assignment.dueDate)}
                </span>
              </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
