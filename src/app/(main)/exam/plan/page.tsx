"use client";

import { useRouter } from "next/navigation";
import { StatTile } from "@/components/features/schedule/StatTile";
import { StudyLoadResultCard } from "@/components/features/schedule/StudyLoadResultCard";
import { formatMinutesKorean } from "@/lib/duration";

// `/exam/plan` — 시험 대비 플랜 생성 (ui_designs/19_exam_plan.png, 05_study_load.png)
const EXAM_CONTEXT = {
  courseName: "경제학",
  examLabel: "중간고사",
  daysUntilExam: 14,
  gradeWeightPercent: 40,
  examScopeLabel: "12장",
  estimatedHours: 18,
};

const DAILY_SESSION_REFERENCE_MINUTES = 180; // 하루 권장 학습 시간 대비 비율 계산용 (3시간 기준)
// "시간표에 배치하기"는 같은 시험의 단계별 학습 계획(20_exam_steps)으로 이어진다
const NEXT_ROUTE = "/exam/steps";

export default function ExamPlanPage() {
  const router = useRouter();
  const { courseName, examLabel, daysUntilExam, gradeWeightPercent, examScopeLabel, estimatedHours } =
    EXAM_CONTEXT;

  const rawDailyMinutes = (estimatedHours * 60) / daysUntilExam;
  const dailyMinutes = Math.round(rawDailyMinutes / 10) * 10;
  const dailyLabel = formatMinutesKorean(dailyMinutes);
  const dailyProgressPercent = Math.round(
    (dailyMinutes / DAILY_SESSION_REFERENCE_MINUTES) * 100
  );

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          시험 대비 플랜 생성
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {courseName} · {examLabel}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="grid grid-cols-2 gap-3">
          <StatTile label="시험일까지" value={`${daysUntilExam}일`} />
          <StatTile label="평가 비율" value={`${gradeWeightPercent}%`} />
          <StatTile label="시험 범위" value={examScopeLabel} />
          <StatTile label="예상 학습" value={`${estimatedHours}h`} />
        </div>

        <div className="mt-4">
          <StudyLoadResultCard
            dailyLabel={dailyLabel}
            totalDays={daysUntilExam}
            dailyProgressPercent={dailyProgressPercent}
          />
        </div>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(NEXT_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          시간표에 배치하기
        </button>
      </div>
    </div>
  );
}
