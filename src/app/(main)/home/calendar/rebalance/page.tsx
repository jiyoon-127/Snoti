"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SparkleIcon, CheckIcon, ChevronLeftIcon, ArrowDownIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlockById, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { previewRebalance, confirmRebalance, type RebalancePlacement } from "@/lib/supabase/rebalance";
import {
  toDateOnly,
  toTimeRangeLabel,
  toMinutes,
  todayDateOnly,
  weekdayLabel,
} from "@/lib/scheduling/format";
import { formatMinutesKorean } from "@/lib/duration";

// `/home/calendar/rebalance` — 일정 재배치 (ui_designs/18_rebalance.png)
const CALENDAR_ROUTE = "/home/calendar";
const RESOLVED_CALENDAR_ROUTE = "/home/calendar?resolved=1";

function relativeDayLabel(iso: string): string {
  const dateOnly = toDateOnly(iso);
  const today = todayDateOnly();
  if (dateOnly === today) return "오늘";
  const diffDays = Math.round(
    (new Date(`${dateOnly}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
      (24 * 60 * 60 * 1000)
  );
  if (diffDays === 1) return "내일";
  if (diffDays === 2) return "모레";
  return `${weekdayLabel(iso)}요일`;
}

export default function CalendarRebalancePage({
  searchParams,
}: {
  searchParams: Promise<{ blockId?: string }>;
}) {
  const router = useRouter();
  const { blockId } = use(searchParams);

  const [original, setOriginal] = useState<UiScheduleBlock | null>(null);
  const [placement, setPlacement] = useState<RebalancePlacement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  async function runPreview(currentBlockId: string, remainingMinutes: number) {
    setIsPlacing(true);
    setLoadError(null);
    try {
      const supabase = createClient();
      const result = await previewRebalance(supabase, {
        blockId: currentBlockId,
        remainingMinutes,
      });
      setPlacement(result);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "재배치안을 계산하지 못했어요."
      );
    } finally {
      setIsPlacing(false);
    }
  }

  useEffect(() => {
    if (!blockId) return;
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const block = await loadScheduleBlockById(supabase, blockId!);
        if (cancelled) return;
        if (!block) {
          setLoadError("원래 일정을 찾을 수 없어요.");
          return;
        }
        setOriginal(block);
        await runPreview(blockId!, toMinutes(block.startsAt, block.endsAt));
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [blockId]);

  function handleRegenerate() {
    if (!blockId || !original) return;
    runPreview(blockId, toMinutes(original.startsAt, original.endsAt));
  }

  async function handleConfirm() {
    if (!blockId || !placement || placement.placed.length === 0) {
      router.push(CALENDAR_ROUTE);
      return;
    }

    setIsConfirming(true);
    setConfirmError(null);
    try {
      const supabase = createClient();
      await confirmRebalance(supabase, {
        originalBlockId: blockId,
        placed: placement.placed,
      });
      router.push(RESOLVED_CALENDAR_ROUTE);
    } catch (error) {
      setConfirmError(
        error instanceof Error ? error.message : "저장하지 못했어요."
      );
      setIsConfirming(false);
    }
  }

  const remainingMinutes = original ? toMinutes(original.startsAt, original.endsAt) : null;

  if (!loadError && original === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-6 pt-6">
        <button
          type="button"
          onClick={() => router.push(CALENDAR_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">일정 재배치</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {original?.title}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        {loadError && (
          <div className="mb-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {original && (
          <>
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">기존 일정</p>
            <div className="mt-2 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-4">
              <div className="flex items-center gap-4">
                <span className="w-14 shrink-0 text-sm text-slate-300 dark:text-slate-600">
                  {relativeDayLabel(original.startsAt)}
                  <br />
                  {toTimeRangeLabel(original.startsAt, original.endsAt).split(" — ")[0]}
                </span>
                <div>
                  <p className="text-base text-slate-400 dark:text-slate-500 line-through">
                    {original.title} · {formatMinutesKorean(remainingMinutes ?? 0)}
                  </p>
                  <p className="text-sm font-semibold text-rose-400">
                    다른 일정과 충돌
                  </p>
                </div>
              </div>
            </div>

            <div className="my-3 flex justify-center text-sky-400">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-50 dark:bg-sky-500/10">
                <ArrowDownIcon className="h-4 w-4" />
              </span>
            </div>

            <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
              <SparkleIcon className="h-4 w-4" />
              빈 시간을 찾아 다시 짤 일정
            </p>

            {isPlacing && (
              <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">계산 중...</p>
            )}

            {!isPlacing && placement && placement.placed.length === 0 && (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                지금은 넣을 수 있는 빈 시간을 찾지 못했어요.
              </p>
            )}

            {!isPlacing && placement && placement.placed.length > 0 && (
              <div className="mt-2 flex flex-col gap-2">
                {placement.placed.map((session, index) => (
                  <div
                    key={`${session.startsAt}-${index}`}
                    className="flex items-center gap-4 rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-4"
                  >
                    <span className="w-14 shrink-0 text-center">
                      <span className="block text-sm font-bold text-sky-600 dark:text-sky-400">
                        {toDateOnly(session.startsAt).slice(5).replace("-", "/")}
                      </span>
                      <span className="block text-xs text-slate-400 dark:text-slate-500">
                        {relativeDayLabel(session.startsAt)}
                      </span>
                    </span>
                    <div>
                      <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {session.title}
                        {placement.placed.length > 1 ? ` · ${index + 1}차` : ""}
                      </p>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {toTimeRangeLabel(session.startsAt, session.endsAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckIcon className="h-4 w-4 shrink-0" />
              빈 시간을 찾아서 배치했어요
            </div>

            {confirmError && (
              <div className="mt-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                {confirmError}
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex flex-col gap-3 px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isConfirming || isPlacing}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isConfirming ? "저장 중..." : "이대로 확정"}
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isPlacing || isConfirming}
            className="flex-1 rounded-2xl bg-slate-100 dark:bg-slate-800 py-4 text-base font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
          >
            {isPlacing ? "재배치 중..." : "다시 배치"}
          </button>
          <button
            type="button"
            onClick={() => router.push(CALENDAR_ROUTE)}
            className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300"
          >
            직접 수정
          </button>
        </div>
      </div>
    </div>
  );
}
