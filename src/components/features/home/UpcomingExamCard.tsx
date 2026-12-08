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
// 홈 위쪽 탭 줄 오른쪽에 붙는 "시험 모아보기(시험 계획)" 바로가기 (제목은 탭이 보여준다).
export function ExamsLinkButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => router.push(EXAMS_ROUTE)}
      aria-label="시험 모아보기"
      className="flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400"
    >
      <ClipboardIcon className="h-4 w-4" />
      전체 보기
    </button>
  );
}

// 시험 색은 초록색(캘린더 점·시험 카드 모두). 다만 당일~D-3은 급하다는 뜻으로 빨간색으로 보여준다 —
// 예전엔 시험이 전부 빨간색이라 오늘 마감 과제(빨간색)와 구분이 안 되고 다 급해 보였다.
// 홈 시험 탭과 시험 목록 화면(/exams)이 같이 쓴다.
const URGENT_EXAM_DAYS = 3;
const EXAM_CARD_STYLES = {
  urgent: {
    card: "border-rose-100 dark:border-rose-500/20 bg-rose-50 dark:bg-rose-500/10",
    dDay: "text-rose-600 dark:text-rose-400",
  },
  later: {
    card: "border-emerald-100 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10",
    dDay: "text-emerald-600 dark:text-emerald-400",
  },
};

export function examCardStyle(daysUntil: number): { card: string; dDay: string } {
  return daysUntil <= URGENT_EXAM_DAYS ? EXAM_CARD_STYLES.urgent : EXAM_CARD_STYLES.later;
}

export function UpcomingExamCard({ exams }: { exams: UpcomingExam[] }) {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2">
        {exams.map((exam) => {
          const style = examCardStyle(exam.daysUntil);
          return (
          <button
            key={`${exam.courseId}-${exam.kind}`}
            type="button"
            onClick={() =>
              router.push(
                exam.assignmentId ? `/assignments/${exam.assignmentId}` : `/exams/${exam.courseId}/${exam.kind}`
              )
            }
            className={`flex items-center gap-3 rounded-xl border p-4 text-left ${style.card}`}
          >
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                {exam.courseName} {exam.examLabel}
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {formatExamDateLabel(exam.examDateIso)} · 평가 비중 {exam.gradeWeightPercent}%
              </span>
            </div>
            <span className={`shrink-0 text-sm font-bold ${style.dDay}`}>
              {exam.daysUntil === 0 ? "오늘 시험" : `D-${exam.daysUntil}`}
            </span>
          </button>
          );
        })}
      </div>
    </div>
  );
}
