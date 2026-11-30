"use client";

import { afterStudySave } from "@/lib/google-calendar/client";
import { useShowPlacementReasons } from "@/hooks/useShowPlacementReasons";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatMinutesEnglish, formatMinutesKorean } from "@/lib/duration";
import { SparkleIcon, XIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { logRebalanceChoice } from "@/lib/supabase/pilotEvents";
import { previewRebalance, confirmRebalance, type RebalancePlacement } from "@/lib/supabase/rebalance";
import { toDateLabel, toTimeRangeLabel } from "@/lib/scheduling/format";

// `/focus/incomplete` — 미완료 처리 (ui_designs/16_incomplete.png)
const DEFAULT_TASK_TITLE = "집중 시간";
const HOME_ROUTE = "/home";

// rebalance/page.tsx의 "AI 배치 이유" 근거 표시와 같은 색 규칙(placeStudyBlocks.ts의 PlacementReason) —
// 예전엔 첫 세션 시간만 한 줄로 보여주고 바로 "확인하고 재배치" 버튼이라, 왜 그 시간에 다시
// 넣었는지도 안 보이고 세션이 여러 개면 나머지는 "외 N개"로만 뭉뚱그려졌다. 재조정이 핵심
// 기능이라는 방향에 맞춰 전체 세션 + 근거를 보여주도록 바꿨다.
const REASON_TONE_CLASS: Record<string, string> = {
  마감: "bg-rose-50 dark:bg-rose-500/10 text-rose-500 dark:text-rose-400",
  중요도: "bg-sky-50 dark:bg-sky-500/10 text-sky-500 dark:text-sky-400",
  빈시간: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  선호시간: "bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400",
};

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
  searchParams: Promise<{ blockId?: string; title?: string; estimated?: string; actual?: string }>;
}) {
  const router = useRouter();
  // 배치 이유 표시 여부 — 지금은 모두에게 보여준다(A/B 실험은 접음, useShowPlacementReasons 참고).
  const showReasons = useShowPlacementReasons();
  const params = use(searchParams);
  const blockId = params.blockId;
  const taskTitle = params.title || DEFAULT_TASK_TITLE;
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
      await logRebalanceChoice(supabase, "incomplete", "rebalanced");
      setIsDone(true);
      router.push(await afterStudySave(HOME_ROUTE));
    } catch (error) {
      setConfirmError(
        error instanceof Error ? error.message : "재배치를 저장하지 못했어요."
      );
      setIsConfirming(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-4 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">미완료 처리</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{taskTitle}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            // 다시 배치할 곳이 있었는데 닫았으면 "안 옮김"으로 기록한다.
            if (placement && placement.placed.length > 0) {
              void logRebalanceChoice(createClient(), "incomplete", "skipped");
            }
            router.push(HOME_ROUTE);
          }}
          aria-label="닫기"
          className="text-slate-300 dark:text-slate-600"
        >
          <XIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="grid grid-cols-2 gap-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 p-4">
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
                    ? "flex items-center gap-3 rounded-xl border border-sky-400 bg-sky-50 dark:bg-sky-500/10 p-4 text-left"
                    : "flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4 text-left"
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

        <div className="mt-6 rounded-xl bg-sky-50 dark:bg-sky-500/10 p-4">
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

          {blockId && placement && placement.placed.length > 0 && (
            <div className="mt-2 flex flex-col gap-2">
              {placement.placed.map((session, index) => (
                <div
                  key={`${session.startsAt}-${index}`}
                  className="rounded-lg bg-white dark:bg-slate-900 p-3"
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                    {toDateLabel(session.startsAt)} {toTimeRangeLabel(session.startsAt, session.endsAt)}
                    {placement.placed.length > 1 ? ` · ${index + 1}차` : ""}
                  </p>
                  {showReasons && session.reasons.length > 0 && (
                    <div className="mt-2 flex flex-col gap-1.5">
                      {session.reasons.map((reason, reasonIndex) => (
                        <div key={`${reason.tag}-${reasonIndex}`} className="flex items-start gap-2">
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                              REASON_TONE_CLASS[reason.tag] ??
                              "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                            }`}
                          >
                            {reason.tag}
                          </span>
                          <span className="text-xs text-slate-600 dark:text-slate-300">
                            {reason.description}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {confirmError && (
            <p className="mt-1.5 text-sm text-rose-600 dark:text-rose-400">{confirmError}</p>
          )}
        </div>
      </div>

      <div className="px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isConfirming || isDone}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isConfirming ? "저장 중..." : "확인하고 재배치"}
        </button>
      </div>
    </div>
  );
}
