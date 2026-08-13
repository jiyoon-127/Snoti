"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProgressRing } from "@/components/ui/ProgressRing";
import {
  AnalysisStepRow,
  type AnalysisStepStatus,
} from "@/components/features/syllabus/AnalysisStepRow";
import { SparkleIcon } from "@/components/ui/icons";

// `/semester/analyzing` — AI 분석 중 (ui_designs/02_analyzing.png)
const ANALYSIS_STEPS = ["과목명 추출", "시험 일정 분석", "과제 일정 분석", "평가 비율 분석"];
const STEP_DURATION_MS = 900;
const NEXT_ROUTE = "/semester/review";

export default function SyllabusAnalyzingPage() {
  const router = useRouter();
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  const isFinished = currentStepIndex >= ANALYSIS_STEPS.length;
  const percent = isFinished
    ? 100
    : Math.round(((currentStepIndex + 0.5) / ANALYSIS_STEPS.length) * 100);

  useEffect(() => {
    if (isFinished) {
      const timer = setTimeout(() => router.replace(NEXT_ROUTE), 500);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(
      () => setCurrentStepIndex((index) => index + 1),
      STEP_DURATION_MS
    );
    return () => clearTimeout(timer);
  }, [currentStepIndex, isFinished, router]);

  function statusFor(index: number): AnalysisStepStatus {
    if (index < currentStepIndex) return "done";
    if (index === currentStepIndex && !isFinished) return "active";
    return "pending";
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900">분석 중</h1>
        <p className="mt-1 text-sm text-slate-500">강의계획서를 읽고 있어요</p>
      </div>

      <div className="flex justify-center px-6 py-10">
        <ProgressRing percent={percent}>
          <span className="text-3xl font-bold text-slate-900">{percent}%</span>
        </ProgressRing>
      </div>

      <div className="px-6">
        {ANALYSIS_STEPS.map((label, index) => (
          <AnalysisStepRow key={label} label={label} status={statusFor(index)} />
        ))}
      </div>

      <div className="mt-auto px-6 pb-8 pt-6">
        <div className="flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
          <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
          Snoti AI가 분석 중
        </div>
      </div>
    </div>
  );
}
