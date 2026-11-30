"use client";

import { afterStudySave } from "@/lib/google-calendar/client";
import { useShowPlacementReasons } from "@/hooks/useShowPlacementReasons";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SparkleIcon, CheckIcon, ChevronLeftIcon, ArrowDownIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { logRebalanceChoice } from "@/lib/supabase/pilotEvents";
import { loadScheduleBlockById, loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { previewRebalance, confirmConflictRebalance, type RebalancePlacement } from "@/lib/supabase/rebalance";
import { confirmRebalanceManual } from "@/lib/supabase/manualPlacement";
import { WeekSlotPicker } from "@/components/features/schedule/WeekSlotPicker";
import {
  toDateOnly,
  toTimeRangeLabel,
  toMinutes,
  todayDateOnly,
  weekdayLabel,
  buildCurrentWeek,
  addMinutesToIso,
  withCourseBracket,
  scheduleBlockDisplayTitle,
} from "@/lib/scheduling/format";
import { formatMinutesKorean } from "@/lib/duration";

// `/home/calendar/rebalance` — 일정 재배치 (ui_designs/18_rebalance.png)
const CALENDAR_ROUTE = "/home/calendar";
const RESOLVED_CALENDAR_ROUTE = "/home/calendar?resolved=1";

// placement_reasons의 tag 종류 (src/lib/scheduling/placeStudyBlocks.ts의 PlacementReason 참고) —
// schedule-preview/[blockId] 페이지의 "AI 배치 이유" 화면과 같은 색 규칙을 쓴다. 재배치도 "왜
// 이 시간에 다시 넣었는지" 근거 없이 결과만 보여주고 있었는데("확정" 버튼만 있고 이유가 안 보임),
// 재조정이 이 프로젝트의 핵심 기능이라는 방향에 맞춰 여기도 같은 근거 표시를 붙였다.
const REASON_TONE_CLASS: Record<string, string> = {
  마감: "bg-rose-50 dark:bg-rose-500/10 text-rose-500 dark:text-rose-400",
  중요도: "bg-sky-50 dark:bg-sky-500/10 text-sky-500 dark:text-sky-400",
  빈시간: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  선호시간: "bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400",
};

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
  // 배치 이유 표시 여부 — 지금은 모두에게 보여준다(A/B 실험은 접음, useShowPlacementReasons 참고).
  const showReasons = useShowPlacementReasons();
  const { blockId } = use(searchParams);

  const [original, setOriginal] = useState<UiScheduleBlock | null>(null);
  const [placement, setPlacement] = useState<RebalancePlacement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // "직접 수정" — AI가 빈 시간을 찾아주는 대신, 주간 시간표에서 사용자가 직접 빈 칸을 탭해서 고르는 모드.
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [weekOffset, setWeekOffset] = useState(0);
  const [weekBlocks, setWeekBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [weekLoadError, setWeekLoadError] = useState<string | null>(null);
  const [manualStartsAt, setManualStartsAt] = useState<string | null>(null);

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
      await confirmConflictRebalance(supabase, {
        originalBlockId: blockId,
        placed: placement.placed,
      });
      await logRebalanceChoice(supabase, "conflict", "rebalanced");
      router.push(await afterStudySave(RESOLVED_CALENDAR_ROUTE));
    } catch (error) {
      setConfirmError(
        error instanceof Error ? error.message : "저장하지 못했어요."
      );
      setIsConfirming(false);
    }
  }

  async function loadWeekBlocks(offset: number) {
    setWeekLoadError(null);
    try {
      const supabase = createClient();
      const days = buildCurrentWeek(offset);
      const result = await loadScheduleBlocks(supabase, {
        from: days[0].dateIso,
        to: days[days.length - 1].dateIso,
      });
      // 재배치 대상 블록 자기 자신은 목록에서 빼야 자기 자신과 겹친다고 오판하지 않는다.
      setWeekBlocks(result.filter((block) => block.id !== blockId));
    } catch (error) {
      setWeekLoadError(error instanceof Error ? error.message : "일정을 불러오지 못했어요.");
    }
  }

  function openManualMode() {
    setMode("manual");
    setManualStartsAt(null);
    setWeekOffset(0);
    setWeekBlocks(null);
    loadWeekBlocks(0);
  }

  function changeWeek(delta: number) {
    const next = weekOffset + delta;
    setWeekOffset(next);
    setManualStartsAt(null);
    setWeekBlocks(null);
    loadWeekBlocks(next);
  }

  async function handleConfirmManual() {
    if (!blockId || !original || !manualStartsAt) return;

    setIsConfirming(true);
    setConfirmError(null);
    try {
      const supabase = createClient();
      await confirmRebalanceManual(supabase, {
        originalBlockId: blockId,
        startsAt: manualStartsAt,
        endsAt: addMinutesToIso(manualStartsAt, toMinutes(original.startsAt, original.endsAt)),
      });
      await logRebalanceChoice(supabase, "conflict", "manual");
      router.push(await afterStudySave(RESOLVED_CALENDAR_ROUTE));
    } catch (error) {
      setConfirmError(error instanceof Error ? error.message : "저장하지 못했어요.");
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

  if (mode === "manual" && original) {
    const days = buildCurrentWeek(weekOffset);
    const weekLabel =
      weekOffset === 0
        ? "이번 주"
        : `${days[0].dateIso.slice(5).replace("-", "/")} ~ ${days[days.length - 1].dateIso.slice(5).replace("-", "/")}`;

    return (
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-6">
          <button
            type="button"
            onClick={() => setMode("auto")}
            aria-label="뒤로"
            className="text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">직접 시간 고르기</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {scheduleBlockDisplayTitle(original)} · {formatMinutesKorean(remainingMinutes ?? 0)}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
          {weekLoadError && (
            <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {weekLoadError}
            </div>
          )}

          {weekBlocks === null ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
          ) : (
            <WeekSlotPicker
              weekDays={days}
              blocks={weekBlocks}
              durationMinutes={remainingMinutes ?? 0}
              selectedStartsAt={manualStartsAt}
              onPick={setManualStartsAt}
              onPrevWeek={() => changeWeek(-1)}
              onNextWeek={() => changeWeek(1)}
              weekLabel={weekLabel}
            />
          )}

          {manualStartsAt && (
            <div className="mt-4 rounded-xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-sm text-sky-700 dark:text-sky-300">
              {weekdayLabel(manualStartsAt)}요일{" "}
              {toTimeRangeLabel(manualStartsAt, addMinutesToIso(manualStartsAt, remainingMinutes ?? 0))}에 배치할게요
            </div>
          )}

          {confirmError && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {confirmError}
            </div>
          )}
        </div>

        <div className="px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={handleConfirmManual}
            disabled={!manualStartsAt || isConfirming}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isConfirming ? "저장 중..." : "이 시간으로 확정"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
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
            {original ? scheduleBlockDisplayTitle(original) : null}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {original && (
          <>
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">기존 일정</p>
            <div className="mt-2 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4">
              <div className="flex items-center gap-4">
                <span className="w-14 shrink-0 text-sm text-slate-300 dark:text-slate-600">
                  {relativeDayLabel(original.startsAt)}
                  <br />
                  {toTimeRangeLabel(original.startsAt, original.endsAt).split(" — ")[0]}
                </span>
                <div>
                  <p className="text-base text-slate-400 dark:text-slate-500 line-through">
                    {scheduleBlockDisplayTitle(original)} · {formatMinutesKorean(remainingMinutes ?? 0)}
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
                    className="rounded-xl bg-sky-50 dark:bg-sky-500/10 p-4"
                  >
                    <div className="flex items-center gap-4">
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
                          {withCourseBracket(original?.courseName, session.title)}
                          {placement.placed.length > 1 ? ` · ${index + 1}차` : ""}
                        </p>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          {toTimeRangeLabel(session.startsAt, session.endsAt)}
                        </p>
                      </div>
                    </div>
                    {/* "왜 하필 여기에 다시 넣었는지" 근거 — 결과만 보여주고 바로 확정하게 하면
                        재배치가 블랙박스처럼 느껴진다는 피드백에 대응. */}
                    {showReasons && session.reasons.length > 0 && (
                      <div className="mt-3 flex flex-col gap-1.5 border-t border-sky-100 dark:border-sky-500/20 pt-3">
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

            <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckIcon className="h-4 w-4 shrink-0" />
              빈 시간을 찾아서 배치했어요
            </div>

            {confirmError && (
              <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                {confirmError}
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex flex-col gap-3 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isConfirming || isPlacing}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isConfirming ? "저장 중..." : "이대로 확정"}
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isPlacing || isConfirming}
            className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 py-4 text-base font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
          >
            {isPlacing ? "재배치 중..." : "다시 배치"}
          </button>
          <button
            type="button"
            onClick={openManualMode}
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300"
          >
            직접 수정
          </button>
        </div>
      </div>
    </div>
  );
}
