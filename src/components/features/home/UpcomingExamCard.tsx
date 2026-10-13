"use client";

import { useRouter } from "next/navigation";
import { ClipboardIcon } from "@/components/ui/icons";
import type { UpcomingExam } from "@/lib/supabase/upcomingExam";

const EXAMS_ROUTE = "/exams";

function formatExamDateLabel(dateIso: string): string {
  const [, month, day] = dateIso.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}

// 다가오는 과제 옆으로 스와이프하면 나오는 "시험 준비" 패널 — 시험 기간(14일 이내 시험이
// 하나라도 있을 때)에만 렌더링된다. 여러 과목 시험이 겹쳐 있으면 전부 가까운 순으로 보여준다
// (예전엔 가장 가까운 시험 하나만 보여줬는데, 다른 과목 시험을 놓칠 수 있어서 전부 보이게 바꿨다).
export function UpcomingExamCard({ exams }: { exams: UpcomingExam[] }) {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">시험 준비</p>
        <button
          type="button"
          onClick={() => router.push(EXAMS_ROUTE)}
          aria-label="시험 모아보기"
          className="flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-600 dark:text-rose-400"
        >
          <ClipboardIcon className="h-4 w-4" />
          시험
        </button>
      </div>
      <div className="flex flex-col gap-2">
        {exams.map((exam) => (
          <button
            key={`${exam.courseId}-${exam.kind}`}
            type="button"
            onClick={() =>
              router.push(
                exam.assignmentId ? `/assignments/${exam.assignmentId}` : `/exams/${exam.courseId}/${exam.kind}`
              )
            }
            className="flex items-center gap-3 rounded-xl border border-rose-100 dark:border-rose-500/20 bg-rose-50 dark:bg-rose-500/10 p-4 text-left"
          >
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                {exam.courseName} {exam.examLabel}
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {formatExamDateLabel(exam.examDateIso)} · 평가 비중 {exam.gradeWeightPercent}%
              </span>
            </div>
            <span className="shrink-0 text-sm font-bold text-rose-600 dark:text-rose-400">
              {exam.daysUntil === 0 ? "오늘 시험" : `D-${exam.daysUntil}`}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
