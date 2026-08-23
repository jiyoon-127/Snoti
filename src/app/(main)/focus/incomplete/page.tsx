"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatMinutesEnglish, formatMinutesKorean } from "@/lib/duration";
import { SparkleIcon, XIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { previewRebalance, confirmRebalance, type RebalancePlacement } from "@/lib/supabase/rebalance";
import { toDateLabel, toTimeRangeLabel } from "@/lib/scheduling/format";

// `/focus/incomplete` — 미완료 처리 (ui_designs/16_incomplete.png)
const DEFAULT_BLOCK_LABEL = "자료구조 프로젝트 · 1차";
const HOME_ROUTE = "/home";

const REASONS = [
  "예상보다 어려웠어요",
  "자료가 부족했어요",
  "집중이 잘 안 됐어요",
  "갑작스러운 개인 일정",
];

// 예상보다 적게 하고 그만뒀으면 "남은 시간 = 예상 - 실제", 이미 예상을 넘겼으면 "마무리용" 고정 30분으로 재배치.
function calculateRemainingMinutes(estimatedMinutes: number, actualMinutes: number): number {
  if (actualMinutes < estimatedMinutes) {
    return estimatedMinutes - actualMinutes;
  }
  return 30;
}

export default function FocusIncompletePage({
  searchParams,
}: {
  searchParams: Promise<{ blockId?: string; block?: string; estimated?: string; actual?: string }>;
}) {
  const router = useRouter();
  const params = use(searchParams);
  const blockId = params.blockId;
  const blockLabel = params.block || DEFAULT_BLOCK_LABEL;
  const estimatedMinutes = Number(params.estimated) || 60;
  const actualMinutes = Number(params.actual) || 100;
  const overMinutes = actualMinutes - estimatedMinutes;
  const remainingMinutes = calculateRemainingMinutes(estimatedMinutes, actualMinutes);

  const [reason, setReason] = useState(REASONS[0]);
  const [placement, setPlacement] = useState<RebalancePlacement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    if (!blockId) return;
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const result = await previewRebalance(supabase, {
          blockId: blockId!,
          remainingMinutes,
        });
        if (!cancelled) setPlacement(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "재배치안을 계산하지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockId]);

  async function handleConfirm() {
    if (!blockId || !placement || placement.placed.length === 0) {
      router.push(HOME_ROUTE);
      return;
    }

    setIsConfirming(true);
    setConfirmError(null);
    try {
      const supabase = createClient();
      await confirmRebalance(supabase, { originalBlockId: blockId, placed: placement.placed });
      setIsDone(true);
      router.push(HOME_ROUTE);
    } catch (error) {
      setConfirmError(
        error instanceof Error ? error.message : "재배치를 저장하지 못했어요."
      );
      setIsConfirming(false);
    }
  }

  const firstSession = placement?.placed[0];

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-6 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">미완료 처리</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{blockLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          aria-label="닫기"
          className="text-slate-300 dark:text-slate-600"
        >
          <XIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="grid grid-cols-2 gap-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 p-4">
          <div>
            <p className="text-sm text-amber-600 dark:text-amber-400">예상 시간</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatMinutesKorean(estimatedMinutes)}
            </p>
          </div>
          <div>
            <p className="text-sm text-amber-600 dark:text-amber-400">진행 시간</p>
            <p className="mt-1 flex items-center gap-1 text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatMinutesEnglish(actualMinutes)}
              {overMinutes > 0 && <span className="text-amber-500">↑</span>}
            </p>
          </div>
          {overMinutes > 0 && (
            <p className="col-span-2 text-sm text-amber-600 dark:text-amber-400">
              예상보다 {overMinutes}분 더 걸렸어요
            </p>
          )}
        </div>

        <p className="mt-6 text-sm font-semibold text-slate-500 dark:text-slate-400">
          왜 다 못 했나요?
        </p>
        <div className="mt-2 flex flex-col gap-2">
          {REASONS.map((option) => {
            const selected = option === reason;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setReason(option)}
                className={
                  selected
                    ? "flex items-center gap-3 rounded-2xl border border-sky-400 bg-sky-50 dark:bg-sky-500/10 p-4 text-left"
                    : "flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 text-left"
                }
              >
                <span
                  className={
                    selected
                      ? "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-sky-500"
                      : "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-slate-300 dark:border-slate-600"
                  }
                >
                  {selected && (
                    <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                  )}
                </span>
                <span className="text-base text-slate-900 dark:text-slate-50">{option}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-6 rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
            <SparkleIcon className="h-4 w-4" />
            남은 작업 자동 재배치
          </p>

          {!blockId && (
            <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">
              남은 <span className="font-bold">{formatMinutesKorean(remainingMinutes)}</span>을
              빈 시간에 재배치할 수 있어요. (이전 링크로 들어와 실제 저장은 건너뛰어요)
            </p>
          )}

          {blockId && loadError && (
            <p className="mt-1.5 text-sm text-rose-600 dark:text-rose-400">{loadError}</p>
          )}

          {blockId && !loadError && !placement && (
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">계산 중...</p>
          )}

          {blockId && placement && placement.placed.length === 0 && (
            <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">
              지금은 남은 <span className="font-bold">{formatMinutesKorean(remainingMinutes)}</span>을
              넣을 빈 시간을 찾지 못했어요.
            </p>
          )}

          {blockId && firstSession && (
            <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">
              남은 <span className="font-bold">{formatMinutesKorean(remainingMinutes)}</span>을{" "}
              <span className="font-bold">
                {toDateLabel(firstSession.startsAt)} {toTimeRangeLabel(firstSession.startsAt, firstSession.endsAt)}
              </span>
              에 재배치
              {placement && placement.placed.length > 1 && ` 외 ${placement.placed.length - 1}개`}
            </p>
          )}

          {confirmError && (
            <p className="mt-1.5 text-sm text-rose-600 dark:text-rose-400">{confirmError}</p>
          )}
        </div>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isConfirming || isDone}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isConfirming ? "저장 중..." : "확인하고 재배치"}
        </button>
      </div>
    </div>
  );
}
