"use client";

import { useRouter } from "next/navigation";
import { ChevronLeftIcon, SparkleIcon } from "@/components/ui/icons";

// `/semester/report/pattern` — 학습 패턴 분석 (ui_designs/22_pattern.png)
const USER_NAME = "하루";
const REPORT_ROUTE = "/semester/report";
const NEXT_SEMESTER_ROUTE = "/semester/upload";
const CHART_HEIGHT_PX = 140;

const HOURLY_FOCUS = [
  { label: "9am", value: 15 },
  { label: "10", value: 25 },
  { label: "11", value: 38 },
  { label: "12", value: 48 },
  { label: "1pm", value: 55 },
  { label: "2", value: 88, highlight: true },
  { label: "3", value: 100, highlight: true },
  { label: "4", value: 85, highlight: true },
  { label: "5", value: 72, highlight: true },
  { label: "6", value: 42 },
];

export default function StudyPatternPage() {
  const router = useRouter();

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-6 pt-6">
        <button
          type="button"
          onClick={() => router.push(REPORT_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">학습 패턴 분석</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {USER_NAME} 님의 한 학기 데이터
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">시간대별 집중도</p>
        <div className="mt-2 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
          <div
            className="flex items-end gap-2"
            style={{ height: CHART_HEIGHT_PX }}
          >
            {HOURLY_FOCUS.map((hour) => (
              <div key={hour.label} className="flex flex-1 flex-col items-center">
                <div
                  className={
                    hour.highlight ? "w-full rounded-md bg-sky-400" : "w-full rounded-md bg-sky-100 dark:bg-sky-500/15"
                  }
                  style={{ height: `${(hour.value / 100) * CHART_HEIGHT_PX}px` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            {HOURLY_FOCUS.map((hour) => (
              <span
                key={hour.label}
                className={
                  hour.highlight
                    ? "flex-1 text-center text-xs font-bold text-sky-600 dark:text-sky-400"
                    : "flex-1 text-center text-xs text-slate-400 dark:text-slate-500"
                }
              >
                {hour.label}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
            <SparkleIcon className="h-4 w-4" />
            학습 패턴 분석
          </p>
          <p className="mt-1.5 text-lg font-bold text-slate-900 dark:text-slate-50">
            가장 집중이 잘 된 시간대 · 오후 2시 — 5시
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            완료율 92% · 평균 집중 1h 15m
          </p>
        </div>

        <div className="mt-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
          💡 다음 학기 <span className="font-bold">어려운 과목을 오후</span>에
          우선 배치
        </div>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(NEXT_SEMESTER_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          다음 학기 시작하기 →
        </button>
      </div>
    </div>
  );
}
