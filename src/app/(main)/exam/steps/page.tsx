"use client";

import { useRouter } from "next/navigation";
import { ExamStageCard, type ExamStage } from "@/components/features/schedule/ExamStageCard";

// `/exam/steps` — 단계별 학습 (ui_designs/20_exam_steps.png)
const COURSE_LABEL = "경제학 중간고사";
const DAYS_LEFT = 7;
const PROGRESS_PERCENT = 35;

const STAGES: ExamStage[] = [
  {
    order: 1,
    title: "핵심 내용 복습",
    dateRangeLabel: "5/13 — 5/15",
    hoursLabel: "6시간",
    status: "active",
    todayFocus: "1~3장 · 정리 노트 작성",
  },
  {
    order: 2,
    title: "기출문제 풀이",
    dateRangeLabel: "5/16 — 5/18",
    hoursLabel: "8시간",
    status: "upcoming",
  },
  {
    order: 3,
    title: "틀린 문제 다시",
    dateRangeLabel: "5/19 — 5/20",
    hoursLabel: "3시간",
    status: "upcoming",
  },
  {
    order: 4,
    title: "시험 전 최종 점검",
    dateRangeLabel: "5/21",
    hoursLabel: "1시간",
    status: "upcoming",
  },
];

const ACTIVE_STAGE = STAGES.find((stage) => stage.status === "active");
const ACTIVE_STAGE_INDEX = STAGES.findIndex((stage) => stage.status === "active") + 1;

export default function ExamStepsPage() {
  const router = useRouter();

  function handleStartToday() {
    const title = ACTIVE_STAGE?.todayFocus ?? ACTIVE_STAGE?.title ?? "오늘 학습";
    const block = `${COURSE_LABEL} · ${ACTIVE_STAGE?.title ?? ""}`;
    const params = new URLSearchParams({ title, block, minutes: "120" });
    router.push(`/focus?${params.toString()}`);
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">{COURSE_LABEL}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          D-{DAYS_LEFT} · 단계별 학습
        </p>

        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-1.5 rounded-full bg-sky-400"
            style={{ width: `${PROGRESS_PERCENT}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
          <span>{PROGRESS_PERCENT}% 진행</span>
          <span>{ACTIVE_STAGE_INDEX}단계 진행 중</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="flex flex-col gap-3">
          {STAGES.map((stage) => (
            <ExamStageCard key={stage.order} stage={stage} />
          ))}
        </div>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={handleStartToday}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          오늘 학습 시작
        </button>
      </div>
    </div>
  );
}
