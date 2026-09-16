"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatMinutesKorean } from "@/lib/duration";
import { createClient } from "@/lib/supabase/client";
import { loadStreakInfo } from "@/lib/supabase/streak";
import { updatePerceivedDifficulty } from "@/lib/supabase/scheduleBlocks";
import { checkMilestone, MILESTONE_MESSAGES } from "@/lib/scheduling/streakMilestones";
import { SparkleIcon, XIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";

// `/focus/complete` — 완료 피드백 (ui_designs/13_complete.png)
// 실제 스트릭 반영은 /focus의 handleComplete에서 이미 끝난 상태로 여기 들어온다.
// streakBefore(완료 처리 직전 값)는 쿼리로 받고, streakAfter(현재 값)는 여기서 다시 조회한다.
const BLOCK_LABEL = "자료구조 과제 1차 블록";
const HOME_ROUTE = "/home";
const DIFFICULTY_OPTIONS = ["쉬움", "적당함", "어려움"] as const;
const DIFFICULTY_VALUES: Record<(typeof DIFFICULTY_OPTIONS)[number], 1 | 2 | 3> = {
  쉬움: 1,
  적당함: 2,
  어려움: 3,
};

export default function FocusCompletePage({
  searchParams,
}: {
  searchParams: Promise<{
    estimated?: string;
    actual?: string;
    streakBefore?: string;
    blockId?: string;
  }>;
}) {
  const router = useRouter();
  const { estimated, actual, streakBefore, blockId } = use(searchParams);
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTY_OPTIONS)[number]>(
    "적당함"
  );

  function handleDifficultyChange(option: (typeof DIFFICULTY_OPTIONS)[number]) {
    setDifficulty(option);
    if (!blockId) return;
    // 실패해도 완료 처리 자체와는 무관한 부가 정보라, 사용자에게 에러를 보여주지 않고 조용히 넘어간다.
    updatePerceivedDifficulty(createClient(), blockId, DIFFICULTY_VALUES[option]).catch(() => {});
  }
  const [streakAfter, setStreakAfter] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const info = await loadStreakInfo(supabase);
        if (!cancelled) setStreakAfter(info.currentStreakDays);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "스트릭 정보를 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const parsedEstimated = Number(estimated);
  const parsedActual = Number(actual);
  const estimatedMinutes = Number.isFinite(parsedEstimated) && estimated !== undefined
    ? parsedEstimated
    : 60;
  const actualMinutes = Number.isFinite(parsedActual) && actual !== undefined
    ? parsedActual
    : 55;
  const diffMinutes = estimatedMinutes - actualMinutes;

  const parsedStreakBefore = Number(streakBefore);
  const streakBeforeValue =
    Number.isFinite(parsedStreakBefore) && streakBefore !== undefined
      ? parsedStreakBefore
      : null;

  const reachedMilestone =
    streakAfter !== null ? checkMilestone(streakBeforeValue, streakAfter).reached : null;

  if (!loadError && streakAfter === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-6 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">완료했어요 🎉</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{BLOCK_LABEL}</p>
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
        {reachedMilestone !== null && (
          <div
            className="mb-4 rounded-2xl p-6 text-center text-white shadow-lg"
            style={{ background: "linear-gradient(135deg, #f59e0b 0%, #ec4899 100%)" }}
          >
            <p className="text-3xl">🎉</p>
            <p className="mt-2 text-xl font-bold">첫 {reachedMilestone}일 연속 달성!</p>
            <p className="mt-1 text-sm text-white/90">{MILESTONE_MESSAGES[reachedMilestone]}</p>
          </div>
        )}

        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 p-6 text-center">
          <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
            오늘 스트릭 유지 완료
          </p>

          {loadError && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{loadError}</p>}

          {!loadError && streakAfter !== null && (
            <div className="mt-3 flex items-center justify-center gap-3">
              {streakBeforeValue !== null && (
                <>
                  <span className="text-3xl font-bold text-emerald-700 dark:text-emerald-300">
                    {streakBeforeValue}일
                  </span>
                  <span className="text-emerald-400">→</span>
                </>
              )}
              <span className="rounded-xl bg-emerald-500 px-4 py-2 text-3xl font-bold text-white">
                {streakAfter}일
              </span>
            </div>
          )}

          <p className="mt-3 text-sm text-emerald-600 dark:text-emerald-400">
            자동 배치 일정 1개 완료
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
            <p className="text-sm text-slate-400 dark:text-slate-500">예상 시간</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatMinutesKorean(estimatedMinutes)}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
            <p className="text-sm text-slate-400 dark:text-slate-500">실제 시간</p>
            <p className="mt-1 flex items-center gap-1 text-xl font-bold text-slate-900 dark:text-slate-50">
              {formatMinutesKorean(actualMinutes)}
              {diffMinutes !== 0 && (
                <span
                  className={diffMinutes > 0 ? "text-emerald-500 dark:text-emerald-400" : "text-rose-500 dark:text-rose-400"}
                >
                  {diffMinutes > 0 ? "↓" : "↑"}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
            <SparkleIcon className="h-4 w-4" />
            다음부터 이렇게 반영할게요
          </p>
          <p className="mt-1.5 text-sm leading-6 text-slate-700 dark:text-slate-200">
            비슷한 계산 과제는{" "}
            {diffMinutes > 0 ? "예상 시간보다 조금 짧게" : "예상 시간보다 여유 있게"},{" "}
            <span className="font-bold">오후 4시대 배치</span> 우선
          </p>
        </div>

        <p className="mt-6 text-sm font-semibold text-slate-500 dark:text-slate-400">
          오늘 집중 난이도
        </p>
        <div className="mt-2 flex gap-2">
          {DIFFICULTY_OPTIONS.map((option) => {
            const selected = option === difficulty;
            return (
              <button
                key={option}
                type="button"
                onClick={() => handleDifficultyChange(option)}
                className={
                  selected
                    ? "flex-1 rounded-2xl border border-sky-400 bg-sky-50 dark:bg-sky-500/10 py-3 text-sm font-bold text-sky-600 dark:text-sky-400"
                    : "flex-1 rounded-2xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
                }
              >
                {option}
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          다음 일정 보기 →
        </button>
      </div>
    </div>
  );
}
