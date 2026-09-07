"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { WeekGrid } from "@/components/features/schedule/WeekGrid";
import { AIWorkSummaryCard } from "@/components/features/schedule/AIWorkSummaryCard";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import type { PlacementStats } from "@/lib/scheduling/placeStudyBlocks";
import { buildCurrentWeekMonToFri, toMonthDay } from "@/lib/scheduling/format";
import { CheckIcon } from "@/components/ui/icons";

// `/semester/schedule-preview` — 자동 배치 결과 (ui_designs/06_auto_schedule.png)
const CONFIRM_ROUTE = "/semester/schedule-preview/confirm";
const weekDays = buildCurrentWeekMonToFri();

export default function SchedulePreviewPage() {
  const router = useRouter();
  const [blocks, setBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [stats, setStats] = useState<PlacementStats | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        // 이 화면에 들어올 때마다 학기 수업표 대비 아직 안 배치된 과제가 있으면 채워 넣는다.
        // (명세서 #2 API — 이미 배치된 과제는 그 라우트 안에서 알아서 건너뛴다)
        const generateResponse = await fetch("/api/schedule/generate", { method: "POST" });
        if (!generateResponse.ok) {
          const body = await generateResponse.json().catch(() => null);
          throw new Error(body?.error ?? "자동 배치에 실패했어요.");
        }
        const generateBody = await generateResponse.json();
        if (!cancelled) setStats(generateBody.stats ?? null);

        const supabase = createClient();
        const from = weekDays[0].dateIso;
        const to = weekDays[weekDays.length - 1].dateIso;
        const result = await loadScheduleBlocks(supabase, { from, to });
        if (!cancelled) setBlocks(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "일정을 불러오지 못했어요."
          );
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSelectBlock(block: UiScheduleBlock) {
    router.push(`/semester/schedule-preview/${block.id}`);
  }

  const studyCount = blocks?.filter((block) => block.tone === "study").length ?? 0;
  const first = toMonthDay(weekDays[0].dateIso);
  const last = toMonthDay(weekDays[weekDays.length - 1].dateIso);

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">자동 배치 결과</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {first.month}월 {first.day}일 — {last.day}일 · 학습 {studyCount}개
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        {loadError && (
          <div className="mb-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {blocks === null ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">배치하는 중...</p>
        ) : (
          <>
            {stats && (
              <div className="mb-4">
                <AIWorkSummaryCard stats={stats} />
              </div>
            )}

            <WeekGrid weekDays={weekDays} blocks={blocks} onSelectBlock={handleSelectBlock} />

            <div className="mt-6 flex items-center gap-2 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckIcon className="h-4 w-4 shrink-0" />
              마감 임박순으로 빈 시간에 자동 배치했어요
            </div>
          </>
        )}
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => {
            const query = stats ? `?stats=${encodeURIComponent(JSON.stringify(stats))}` : "";
            router.push(`${CONFIRM_ROUTE}${query}`);
          }}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          이대로 시작하기
        </button>
      </div>
    </div>
  );
}
