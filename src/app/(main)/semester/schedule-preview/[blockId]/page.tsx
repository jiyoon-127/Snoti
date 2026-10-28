"use client";

import { useShowPlacementReasons } from "@/hooks/useShowPlacementReasons";
import { use, useEffect, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlockById, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { toDateLabel, toDurationLabel, toTimeRangeLabel, scheduleBlockDisplayTitle } from "@/lib/scheduling/format";
import { ChevronLeftIcon, SparkleIcon } from "@/components/ui/icons";

// `/semester/schedule-preview/[blockId]` — AI 배치 이유 (ui_designs/07_reasoning.png)
const GRID_ROUTE = "/semester/schedule-preview";
const REGENERATE_DELAY_MS = 900;

// placement_reasons의 tag는 "마감"|"중요도"|"빈시간" (src/lib/scheduling/placeStudyBlocks.ts 참고)
const REASON_TONE_CLASS: Record<string, string> = {
  마감: "bg-rose-50 dark:bg-rose-500/10 text-rose-500 dark:text-rose-400",
  중요도: "bg-sky-50 dark:bg-sky-500/10 text-sky-500 dark:text-sky-400",
  빈시간: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
};

export default function ScheduleReasoningPage({
  params,
}: {
  params: Promise<{ blockId: string }>;
}) {
  const { blockId } = use(params);
  const router = useRouter();
  // 배치 이유 표시 여부 — 지금은 모두에게 보여준다(A/B 실험은 접음, useShowPlacementReasons 참고).
  const showReasons = useShowPlacementReasons();
  const [block, setBlock] = useState<UiScheduleBlock | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRegenerating, setIsRegenerating] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const result = await loadScheduleBlockById(supabase, blockId);
        if (!cancelled) {
          setBlock(result);
          setIsLoading(false);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "블록을 불러오지 못했어요."
          );
          setIsLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [blockId]);

  if (loadError) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <p className="text-sm text-rose-600 dark:text-rose-400">{loadError}</p>
      </div>
    );
  }

  if (isLoading) {
    return null;
  }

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
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(GRID_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
            {scheduleBlockDisplayTitle(block)}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {toDateLabel(block.startsAt)} · {toTimeRangeLabel(block.startsAt, block.endsAt)}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <div className="rounded-xl bg-sky-50 dark:bg-sky-500/10 p-5">
          <p className="text-xs font-bold text-sky-500 dark:text-sky-400">학습 블록</p>
          <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
            {scheduleBlockDisplayTitle(block)} · {toDurationLabel(block.startsAt, block.endsAt)}
          </p>
          {showReasons && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{placementNote}</p>}
        </div>

        {showReasons && (<>
        <p className="mt-6 flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <SparkleIcon className="h-4 w-4 text-sky-400" />
          마감일과 평가비중을 따져 이렇게 배치했어요
        </p>

        <div className="mt-3 flex flex-col gap-3">
          {block.reasons.map((reason, index) => (
            <div
              key={`${reason.tag}-${index}`}
              className="flex items-center gap-3 rounded-xl border border-slate-100 dark:border-slate-800 p-4"
            >
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                  REASON_TONE_CLASS[reason.tag] ?? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                }`}
              >
                {reason.tag}
              </span>
              <span className="text-sm text-slate-700 dark:text-slate-200">
                {reason.description}
              </span>
            </div>
          ))}
        </div>
        </>)}
      </div>

      <div className="flex items-center gap-3 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handleRegenerate}
          disabled={isRegenerating}
          className="rounded-xl bg-slate-100 dark:bg-slate-800 px-6 py-4 text-base font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
        >
          {isRegenerating ? "재배치 중..." : "다시 배치"}
        </button>
        <button
          type="button"
          onClick={() => router.push(GRID_ROUTE)}
          disabled={isRegenerating}
          className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          이대로 진행
        </button>
      </div>
    </div>
  );
}
