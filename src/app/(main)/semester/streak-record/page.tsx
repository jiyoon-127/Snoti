"use client";

import { useRouter } from "next/navigation";
import { StreakHeatmap, type HeatmapWeek } from "@/components/features/streak/StreakHeatmap";
import { ChevronLeftIcon, FlameIcon, SparkleIcon } from "@/components/ui/icons";

// `/semester/streak-record` — 스트릭 기록 (ui_designs/32_streak_record.png)
const SEMESTER_LABEL = "2026년 1학기";
const MAX_STREAK_DAYS = 27;
const TOTAL_ACTIVE_DAYS = 92;
const BREAK_COUNT = 3;
const BACK_ROUTE = "/home/streak";

const WEEKS: HeatmapWeek[] = [
  { monthLabel: "3월", days: ["active", "active", "active", "active", "active", "rest", "active"] },
  { days: ["active", "active", "active", "rest", "active", "active", "active"] },
  { monthLabel: "4월", days: ["peak", "peak", "peak", "peak", "peak", "peak", "peak"] },
  { days: ["peak", "peak", "peak", "peak", "peak", "peak", "rest"] },
  { monthLabel: "5월", days: ["rest", "active", "active", "active", "active", "active", "active"] },
  { days: ["active", "active", "active", "active", "active", "active", "active"] },
  { monthLabel: "6월", days: ["active", "active", "active", "rest", "rest", "rest", "rest"] },
];

export default function StreakRecordPage() {
  const router = useRouter();

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-6 pt-6">
        <button
          type="button"
          onClick={() => router.push(BACK_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">스트릭 기록</h1>
          <p className="mt-0.5 text-sm text-slate-500">{SEMESTER_LABEL}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="relative overflow-hidden rounded-2xl bg-emerald-50 p-6 text-center">
          <FlameIcon className="absolute -right-2 -top-2 h-24 w-24 text-emerald-100" />
          <p className="relative text-sm font-semibold text-emerald-600">
            최대 연속 학습
          </p>
          <p className="relative mt-1 text-5xl font-bold text-slate-900">
            {MAX_STREAK_DAYS}
            <span className="text-2xl text-emerald-600">일</span>
          </p>
          <p className="relative mt-2 text-sm text-emerald-700">
            총 {TOTAL_ACTIVE_DAYS}일 활동 · 끊긴 횟수 {BREAK_COUNT}회
          </p>
        </div>

        <p className="mt-6 text-sm font-semibold text-slate-500">
          한 학기 학습 활동
        </p>
        <div className="mt-2">
          <StreakHeatmap weeks={WEEKS} />
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-slate-700">
          <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
          중간에 끊긴 적도 있지만 다시 이어갔어요.{" "}
          <span className="font-bold">{TOTAL_ACTIVE_DAYS}일</span> 활동했어요.
        </div>
      </div>
    </div>
  );
}
