"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  getStudyBlocksSorted,
  STUDY_BLOCK_COUNT,
  TODAY_DAY_INDEX,
} from "@/components/features/schedule/mockScheduleBlocks";
import { FlameIcon, SparkleIcon } from "@/components/ui/icons";

// `/semester/schedule-preview/confirm` — 학습 일정 확인 (ui_designs/08_confirm.png)
const GRID_ROUTE = "/semester/schedule-preview";
const MANUAL_EDIT_ROUTE = "/home/calendar";
const HOME_ROUTE = "/home";
const COLLAPSED_COUNT = 3;
const REGENERATE_DELAY_MS = 900;
const TOTAL_DAYS_SPAN = 14;

export default function SchedulePreviewConfirmPage() {
  const router = useRouter();
  const [showAll, setShowAll] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);

  const blocks = getStudyBlocksSorted();
  const visibleBlocks = showAll ? blocks : blocks.slice(0, COLLAPSED_COUNT);
  const hiddenCount = blocks.length - COLLAPSED_COUNT;

  function handleRegenerate() {
    setIsRegenerating(true);
    setTimeout(() => router.push(GRID_ROUTE), REGENERATE_DELAY_MS);
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900">학습 일정 확인</h1>
        <p className="mt-1 text-sm text-slate-500">
          총 {STUDY_BLOCK_COUNT}개 블록 · {TOTAL_DAYS_SPAN}일 분산
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="flex flex-col gap-3">
          {visibleBlocks.map((block) => {
            const isToday = block.day === TODAY_DAY_INDEX;
            return (
              <button
                key={block.id}
                type="button"
                onClick={() =>
                  router.push(`/semester/schedule-preview/${block.id}`)
                }
                className={
                  isToday
                    ? "flex items-center gap-4 rounded-2xl bg-sky-50 p-4 text-left"
                    : "flex items-center gap-4 rounded-2xl border border-slate-100 bg-white p-4 text-left"
                }
              >
                <div className="w-12 shrink-0 text-center">
                  <p className="text-sm font-bold text-slate-900">
                    {block.dateLabel.split(" ")[0]}
                  </p>
                  <p className="text-xs text-slate-400">
                    {isToday ? "오늘" : block.dateLabel.split(" ")[1]}
                  </p>
                </div>
                <div className="flex-1">
                  <p className="text-base font-bold text-slate-900">
                    {block.title} · {block.durationLabel}
                  </p>
                  <p className="text-sm text-slate-400">
                    {block.timeRangeLabel}
                  </p>
                </div>
                {isToday && (
                  <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
                )}
              </button>
            );
          })}
        </div>

        {!showAll && hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="mt-3 w-full text-center text-sm text-slate-400"
          >
            + {hiddenCount}개 더
          </button>
        )}

        <div className="mt-6 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <FlameIcon className="h-4 w-4 shrink-0" />
          오늘 첫 블록 완료 시 스트릭 시작
        </div>
      </div>

      <div className="flex flex-col gap-3 px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          이대로 확정
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isRegenerating}
            className="flex-1 rounded-2xl bg-slate-100 py-4 text-base font-bold text-slate-500 disabled:opacity-60"
          >
            {isRegenerating ? "재배치 중..." : "다시 배치"}
          </button>
          <button
            type="button"
            onClick={() => router.push(MANUAL_EDIT_ROUTE)}
            className="flex-1 rounded-2xl border border-slate-200 py-4 text-base font-bold text-slate-600"
          >
            직접 수정
          </button>
        </div>
      </div>
    </div>
  );
}
