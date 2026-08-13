"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { notFound } from "next/navigation";
import { getBlockById } from "@/components/features/schedule/mockScheduleBlocks";
import { ChevronLeftIcon, SparkleIcon } from "@/components/ui/icons";

// `/semester/schedule-preview/[blockId]` — AI 배치 이유 (ui_designs/07_reasoning.png)
const GRID_ROUTE = "/semester/schedule-preview";
const REGENERATE_DELAY_MS = 900;

export default function ScheduleReasoningPage({
  params,
}: {
  params: Promise<{ blockId: string }>;
}) {
  const { blockId } = use(params);
  const router = useRouter();
  const [isRegenerating, setIsRegenerating] = useState(false);

  const block = getBlockById(blockId);
  if (!block || block.tone !== "study" || !block.reasons) {
    notFound();
  }

  const placementNote =
    block.reasons.find((reason) => reason.tag === "빈시간")?.description ?? "";

  function handleRegenerate() {
    setIsRegenerating(true);
    setTimeout(() => router.push(GRID_ROUTE), REGENERATE_DELAY_MS);
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-6 pt-6">
        <button
          type="button"
          onClick={() => router.push(GRID_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">{block.title}</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {block.dateLabel} · {block.timeRangeLabel}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="rounded-2xl bg-sky-50 p-5">
          <p className="text-xs font-bold text-sky-500">학습 블록</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {block.title} · {block.durationLabel}
          </p>
          <p className="mt-1 text-sm text-slate-500">{placementNote}</p>
        </div>

        <p className="mt-6 flex items-center gap-1.5 text-sm font-semibold text-slate-600">
          <SparkleIcon className="h-4 w-4 text-sky-400" />
          AI는 이렇게 배치했어요
        </p>

        <div className="mt-3 flex flex-col gap-3">
          {block.reasons.map((reason) => (
            <div
              key={reason.tag}
              className="flex items-center gap-3 rounded-2xl border border-slate-100 p-4"
            >
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${reason.toneClass}`}
              >
                {reason.tag}
              </span>
              <span className="text-sm text-slate-700">
                {reason.description}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3 px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={handleRegenerate}
          disabled={isRegenerating}
          className="rounded-2xl bg-slate-100 px-6 py-4 text-base font-bold text-slate-500 disabled:opacity-60"
        >
          {isRegenerating ? "재배치 중..." : "다시 배치"}
        </button>
        <button
          type="button"
          onClick={() => router.push(GRID_ROUTE)}
          disabled={isRegenerating}
          className="flex-1 rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          이대로 진행
        </button>
      </div>
    </div>
  );
}
