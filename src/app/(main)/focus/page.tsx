"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { StatTile } from "@/components/features/schedule/StatTile";
import { AlertCircleIcon, ChevronLeftIcon } from "@/components/ui/icons";
import { formatMMSS, formatMinutesEnglish, formatMinutesKorean } from "@/lib/duration";
import { createClient } from "@/lib/supabase/client";
import { completeScheduleBlock, markScheduleBlockIncomplete } from "@/lib/supabase/scheduleBlocks";
import { loadStreakInfo } from "@/lib/supabase/streak";

// `/focus` — 집중 모드 (ui_designs/12_focus.png, 31_overtime.png)
// title/block/minutes 쿼리 파라미터로 다른 화면(예: 시험 단계별 학습)에서 특정 과제를 넘겨줄 수 있다.
// blockId가 있으면(홈 화면의 study 블록에서 들어온 경우) 완료/미완료 시 실제 schedule_blocks에 저장한다.
const DEFAULT_TASK_TITLE = "집중 시간";
const DEFAULT_ESTIMATED_MINUTES = 60;
const EXTEND_MINUTES = 15;
const COMPLETE_ROUTE = "/focus/complete";
const INCOMPLETE_ROUTE = "/focus/incomplete";
const HOME_ROUTE = "/home";

export default function FocusPage({
  searchParams,
}: {
  searchParams: Promise<{ title?: string; block?: string; minutes?: string; blockId?: string }>;
}) {
  const router = useRouter();
  const params = use(searchParams);
  const taskTitle = params.title || DEFAULT_TASK_TITLE;
  const blockId = params.blockId;
  const initialEstimatedMinutes =
    Number(params.minutes) > 0 ? Number(params.minutes) : DEFAULT_ESTIMATED_MINUTES;

  const [isPaused, setIsPaused] = useState(false);
  const [estimatedMinutes, setEstimatedMinutes] = useState(initialEstimatedMinutes);
  const [remainingSeconds, setRemainingSeconds] = useState(initialEstimatedMinutes * 60);
  const [overtimeSeconds, setOvertimeSeconds] = useState(0);
  const [doNotDisturb, setDoNotDisturb] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // remainingSeconds가 0이 되는 순간 자연스럽게 시간 초과 상태가 된다 (별도 상태로 동기화하지 않음)
  const phase: "active" | "overtime" = remainingSeconds > 0 ? "active" : "overtime";

  useEffect(() => {
    if (isPaused) return;
    const id = setInterval(() => {
      setRemainingSeconds((seconds) => {
        if (seconds > 0) return seconds - 1;
        setOvertimeSeconds((overtime) => overtime + 1);
        return 0;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [isPaused]);

  async function handleComplete() {
    const elapsedMinutes = Math.round(
      (estimatedMinutes * 60 - remainingSeconds) / 60
    );

    if (!blockId) {
      const query = new URLSearchParams({
        title: taskTitle,
        estimated: String(estimatedMinutes),
        actual: String(elapsedMinutes),
      });
      router.push(`${COMPLETE_ROUTE}?${query.toString()}`);
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      // 완료 처리 "전" 스트릭을 먼저 구해서 넘겨줘야, 완료 화면에서 "전 -> 후" 변화를 보여줄 수 있다.
      const before = await loadStreakInfo(supabase);
      await completeScheduleBlock(supabase, blockId, elapsedMinutes);

      const query = new URLSearchParams({
        title: taskTitle,
        estimated: String(estimatedMinutes),
        actual: String(elapsedMinutes),
        streakBefore: String(before.currentStreakDays),
        blockId,
      });
      router.push(`${COMPLETE_ROUTE}?${query.toString()}`);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "저장 중 오류가 발생했어요."
      );
      setIsSaving(false);
    }
  }

  async function handleMarkIncomplete() {
    if (!blockId) {
      const query = new URLSearchParams({
        title: taskTitle,
        estimated: String(estimatedMinutes),
        actual: String(totalElapsedMinutes),
      });
      router.push(`${INCOMPLETE_ROUTE}?${query.toString()}`);
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await markScheduleBlockIncomplete(supabase, blockId, totalElapsedMinutes);

      const query = new URLSearchParams({
        blockId,
        title: taskTitle,
        estimated: String(estimatedMinutes),
        actual: String(totalElapsedMinutes),
      });
      router.push(`${INCOMPLETE_ROUTE}?${query.toString()}`);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "저장 중 오류가 발생했어요."
      );
      setIsSaving(false);
    }
  }

  function handleExtend() {
    setEstimatedMinutes((minutes) => minutes + EXTEND_MINUTES);
    setRemainingSeconds(EXTEND_MINUTES * 60);
    setOvertimeSeconds(0);
    setIsPaused(false);
  }

  const overtimeMinutes = Math.floor(overtimeSeconds / 60);
  const totalElapsedMinutes = estimatedMinutes + overtimeMinutes;
  const ringPercent =
    phase === "active"
      ? (remainingSeconds / (estimatedMinutes * 60)) * 100
      : 100;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-4 pt-6">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => router.push(HOME_ROUTE)}
            aria-label="뒤로"
            className="mt-1 text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">집중 모드</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{taskTitle}</p>
          </div>
        </div>
        <span
          className={
            phase === "overtime"
              ? "shrink-0 rounded-full bg-rose-100 dark:bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-600 dark:text-rose-400"
              : "shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400"
          }
        >
          {phase === "overtime" ? "시간 초과" : "스트릭 유지 중"}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-8">
        <div className="flex justify-center">
          <ProgressRing
            percent={ringPercent}
            color={
              phase === "overtime"
                ? "var(--color-rose-400, #fb7185)"
                : "var(--color-sky-400, #38bdf8)"
            }
          >
            {phase === "active" ? (
              <div className="text-center">
                <p className="text-4xl font-bold text-slate-900 dark:text-slate-50">
                  {formatMMSS(remainingSeconds)}
                </p>
                <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">남은 집중 시간</p>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-4xl font-bold text-rose-600 dark:text-rose-400">
                  {formatMinutesEnglish(totalElapsedMinutes)}
                </p>
                <p className="mt-1 text-sm text-rose-400">
                  +{overtimeMinutes}분 초과
                </p>
              </div>
            )}
          </ProgressRing>
        </div>

        {phase === "active" ? (
          <div className="mt-8 flex flex-col gap-4">
            <div>
              <p className="text-base font-bold text-slate-900 dark:text-slate-50">{taskTitle}</p>
              <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">
                예상 시간 {formatMinutesKorean(estimatedMinutes)}으로 계산했어요
              </p>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-slate-800 p-4">
              <div>
                <p className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  방해금지 모드
                </p>
                <p className="text-sm text-slate-400 dark:text-slate-500">허용: LMS · 계산기</p>
              </div>
              <ToggleSwitch
                checked={doNotDisturb}
                onChange={setDoNotDisturb}
                label="방해금지 모드"
              />
            </div>
          </div>
        ) : (
          <div className="mt-8 flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-2">
              <StatTile label="예상" value={formatMinutesEnglish(estimatedMinutes)} />
              <StatTile label="실제" value={formatMinutesEnglish(totalElapsedMinutes)} />
              <StatTile label="상태" value="미완료" />
            </div>
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
              <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              예상 시간이 끝났지만 진행 중이에요. 어떻게 마무리할까요?
            </div>
          </div>
        )}

        {saveError && (
          <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-4 pb-8 pt-4">
        {phase === "active" ? (
          <>
            <button
              type="button"
              onClick={() => setIsPaused((paused) => !paused)}
              disabled={isSaving}
              className="rounded-xl bg-slate-800 dark:bg-slate-700 px-6 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              {isPaused ? "재개" : "일시정지"}
            </button>
            <button
              type="button"
              onClick={handleComplete}
              disabled={isSaving}
              className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              {isSaving ? "저장 중..." : "완료하기"}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handleExtend}
              disabled={isSaving}
              className="rounded-xl bg-slate-800 dark:bg-slate-700 px-6 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              15분 더
            </button>
            <button
              type="button"
              onClick={handleMarkIncomplete}
              disabled={isSaving}
              className="flex-1 rounded-xl bg-amber-500 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              {isSaving ? "저장 중..." : "미완료로 종료"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
