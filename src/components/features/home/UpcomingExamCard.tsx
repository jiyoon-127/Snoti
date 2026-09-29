import type { UpcomingExam } from "@/lib/supabase/upcomingExam";

function formatExamDateLabel(dateIso: string): string {
  const [, month, day] = dateIso.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}

// 다가오는 과제 옆으로 스와이프하면 나오는 "시험 준비" 패널 — 시험 기간(loadUpcomingExam이 null이
// 아닐 때)에만 렌더링된다.
export function UpcomingExamCard({ exam }: { exam: UpcomingExam }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">시험 준비</p>
      <div className="flex items-center gap-3 rounded-xl border border-rose-100 dark:border-rose-500/20 bg-rose-50 dark:bg-rose-500/10 p-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base font-bold text-slate-900 dark:text-slate-50">
            {exam.courseName} {exam.examLabel}
          </span>
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {formatExamDateLabel(exam.examDateIso)} · 평가 비중 {exam.gradeWeightPercent}%
          </span>
        </div>
        <span className="shrink-0 text-sm font-bold text-rose-600 dark:text-rose-400">
          {exam.daysUntil === 0 ? "오늘 시험" : `D-${exam.daysUntil}`}
        </span>
      </div>
    </div>
  );
}
