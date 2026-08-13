"use client";

import { useRouter } from "next/navigation";
import { WeekGrid } from "@/components/features/schedule/WeekGrid";
import {
  STUDY_BLOCK_COUNT,
  type ScheduleBlock,
} from "@/components/features/schedule/mockScheduleBlocks";
import { CheckIcon } from "@/components/ui/icons";

// `/semester/schedule-preview` — AI 배치 결과 (ui_designs/06_auto_schedule.png)
const CONFIRM_ROUTE = "/semester/schedule-preview/confirm";

export default function SchedulePreviewPage() {
  const router = useRouter();

  function handleSelectBlock(block: ScheduleBlock) {
    router.push(`/semester/schedule-preview/${block.id}`);
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900">AI 배치 결과</h1>
        <p className="mt-1 text-sm text-slate-500">
          5월 11일 — 15일 · 학습 {STUDY_BLOCK_COUNT}개
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <WeekGrid onSelectBlock={handleSelectBlock} />

        <div className="mt-6 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckIcon className="h-4 w-4 shrink-0" />
          충돌 없이 빈 시간에만 배치했어요
        </div>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(CONFIRM_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          이대로 시작하기
        </button>
      </div>
    </div>
  );
}
