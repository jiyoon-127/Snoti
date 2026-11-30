"use client";

import { GoogleCalendar } from "@/components/features/settings/GoogleCalendar";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import type { PlacementStats } from "@/lib/scheduling/placeStudyBlocks";
import { AIWorkSummaryCard } from "@/components/features/schedule/AIWorkSummaryCard";
import {
  toDateLabel,
  toDateOnly,
  toDurationLabel,
  toTimeRangeLabel,
  todayDateOnly,
  scheduleBlockDisplayTitle,
} from "@/lib/scheduling/format";
import { FlameIcon, SparkleIcon } from "@/components/ui/icons";

// `/semester/schedule-preview/confirm` — 학습 일정 확인 (ui_designs/08_confirm.png)
const GRID_ROUTE = "/semester/schedule-preview";
const MANUAL_EDIT_ROUTE = "/home/calendar";
const HOME_ROUTE = "/home";
const COLLAPSED_COUNT = 3;
const REGENERATE_DELAY_MS = 900;
const RANGE_DAYS = 120; // 오늘부터 넉넉히 120일 범위까지 훑어서 이번 학기 배치분을 전부 가져온다

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function parseStats(raw: string | undefined): PlacementStats | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.consideredTasks === "number" &&
      typeof parsed?.candidateSlots === "number" &&
      typeof parsed?.conflictsAvoided === "number"
    ) {
      return parsed;
    }
  } catch {
    // 잘못된 값이면 그냥 카드 없이 보여준다
  }
  return null;
}

export default function SchedulePreviewConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ stats?: string }>;
}) {
  const router = useRouter();
  const { stats: statsParam } = use(searchParams);
  const stats = parseStats(statsParam);
  const [showAll, setShowAll] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [blocks, setBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const today = todayDateOnly();
        const result = await loadScheduleBlocks(supabase, {
          from: today,
          to: addDaysIso(today, RANGE_DAYS),
        });
        if (!cancelled) setBlocks(result.filter((block) => block.tone === "study"));
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "학습 일정을 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleRegenerate() {
    setIsRegenerating(true);
    setTimeout(() => router.push(GRID_ROUTE), REGENERATE_DELAY_MS);
  }

  if (loadError) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <p className="text-sm text-rose-600 dark:text-rose-400">{loadError}</p>
      </div>
    );
  }

  if (blocks === null) {
    return null;
  }

  const today = todayDateOnly();
  const visibleBlocks = showAll ? blocks : blocks.slice(0, COLLAPSED_COUNT);
  const hiddenCount = blocks.length - COLLAPSED_COUNT;
  const distinctDayCount = new Set(blocks.map((block) => toDateOnly(block.startsAt))).size;

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-4 pt-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">학습 일정 확인</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          총 {blocks.length}개 블록 · {distinctDayCount}일 분산
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        <GoogleCalendar />
        {stats && (
          <div className="mb-4">
            <AIWorkSummaryCard stats={stats} />
          </div>
        )}

        {blocks.length === 0 && (
          <p className="text-sm text-slate-400 dark:text-slate-500">아직 배치된 학습 블록이 없어요.</p>
        )}

        <div className="flex flex-col gap-3">
          {visibleBlocks.map((block) => {
            const isToday = toDateOnly(block.startsAt) === today;
            const [dateOnly, weekdayLabel] = toDateLabel(block.startsAt).split(" ");
            return (
              <button
                key={block.id}
                type="button"
                onClick={() => router.push(`/semester/schedule-preview/${block.id}`)}
                className={
                  isToday
                    ? "flex items-center gap-4 rounded-xl bg-sky-50 dark:bg-sky-500/10 p-4 text-left"
                    : "flex items-center gap-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left"
                }
              >
                <div className="w-12 shrink-0 text-center">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-50">{dateOnly}</p>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    {isToday ? "오늘" : weekdayLabel}
                  </p>
                </div>
                <div className="flex-1">
                  <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                    {scheduleBlockDisplayTitle(block)} · {toDurationLabel(block.startsAt, block.endsAt)}
                  </p>
                  <p className="text-sm text-slate-400 dark:text-slate-500">
                    {toTimeRangeLabel(block.startsAt, block.endsAt)}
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
            className="mt-3 w-full text-center text-sm text-slate-400 dark:text-slate-500"
          >
            + {hiddenCount}개 더
          </button>
        )}

        <div className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          <FlameIcon className="h-4 w-4 shrink-0" />
          오늘 첫 블록 완료 시 스트릭 시작
        </div>
      </div>

      <div className="flex flex-col gap-3 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          이대로 확정
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isRegenerating}
            className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 py-4 text-base font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
          >
            {isRegenerating ? "재배치 중..." : "다시 배치"}
          </button>
          <button
            type="button"
            onClick={() => router.push(MANUAL_EDIT_ROUTE)}
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300"
          >
            직접 수정
          </button>
        </div>
      </div>
    </div>
  );
}
