"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { WeekCheckRow } from "@/components/features/streak/WeekCheckRow";
import { FlameIcon, SparkleIcon } from "@/components/ui/icons";
import { formatMinutesEnglish } from "@/lib/duration";
import { createClient } from "@/lib/supabase/client";
import { loadStreakInfo, type StreakInfo } from "@/lib/supabase/streak";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import {
  weekdayLabel,
  addDaysIso,
  todayDateOnly,
  toKoreanTimeLabel,
  toMinutes,
  scheduleBlockDisplayTitle,
} from "@/lib/scheduling/format";

// `/home/streak` — 스트릭 상세 (ui_designs/14_streak.png)
const CALENDAR_ROUTE = "/home/calendar";
const STREAK_RECORD_ROUTE = "/semester/streak-record";

export default function StreakDetailPage() {
  const router = useRouter();
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  // undefined = 아직 안 불러옴, null = 내일 일정이 하나도 없음.
  const [tomorrowFirstItem, setTomorrowFirstItem] = useState<UiScheduleBlock | null | undefined>(
    undefined
  );

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const result = await loadStreakInfo(supabase);
        if (!cancelled) setStreak(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "스트릭 정보를 불러오지 못했어요."
          );
        }
      }
    }

    async function loadTomorrowFirstItem() {
      try {
        const supabase = createClient();
        const tomorrowIso = addDaysIso(todayDateOnly(), 1);
        const items = await loadScheduleBlocks(supabase, { from: tomorrowIso, to: tomorrowIso });
        if (!cancelled) setTomorrowFirstItem(items[0] ?? null);
      } catch {
        // 부가 정보라 실패해도 조용히 무시 — 아래 안내 박스만 안 보이면 된다.
        if (!cancelled) setTomorrowFirstItem(null);
      }
    }

    load();
    loadTomorrowFirstItem();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleShare() {
    if (!streak) return;
    const shareData = {
      title: "Snoti 스트릭",
      text: `${streak.currentStreakDays}일 연속 학습 중이에요! 🔥`,
    };
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {
        // 사용자가 공유를 취소한 경우 등은 무시
      }
      return;
    }
    setShareNotice("이 브라우저에서는 공유하기가 지원되지 않아요");
    setTimeout(() => setShareNotice(null), 2000);
  }

  if (loadError) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <p className="text-sm text-rose-600 dark:text-rose-400">{loadError}</p>
      </div>
    );
  }

  if (!streak) {
    return null;
  }

  const todayActive = streak.last7Days.at(-1)?.active ?? false;
  const yesterdayStreakDays = todayActive
    ? Math.max(streak.currentStreakDays - 1, 0)
    : streak.currentStreakDays;

  return (
    <div className="flex flex-1 flex-col bg-gradient-to-b from-emerald-100 via-emerald-50 to-white dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900">
      <div className="flex flex-1 flex-col items-center px-4 pt-10 text-center">
        <span className="flex h-24 w-24 items-center justify-center rounded-full bg-emerald-400 dark:bg-emerald-500 text-white">
          <FlameIcon className="h-11 w-11" />
        </span>
        <p className="mt-4 text-base text-emerald-700 dark:text-emerald-300">연속 학습</p>
        <p className="mt-1 text-6xl font-bold text-slate-900 dark:text-slate-50">
          {streak.currentStreakDays}
          <span className="text-3xl text-emerald-600 dark:text-emerald-400">일</span>
        </p>
        {todayActive ? (
          <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">
            +1일 — 어제({yesterdayStreakDays}일)보다 1일 더
          </p>
        ) : (
          <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">
            오늘 학습을 완료하면 {streak.currentStreakDays + 1}일이 돼요
          </p>
        )}

        <div className="mt-6 w-full">
          <WeekCheckRow
            days={streak.last7Days.map((day) => ({
              label: weekdayLabel(day.date),
              active: day.active,
              isToday: day.isToday,
            }))}
          />
        </div>

        {tomorrowFirstItem && (
          <div className="mt-4 w-full rounded-xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-left text-sm text-slate-700 dark:text-slate-200">
            <span className="mr-1 inline-flex align-middle text-sky-400">
              <SparkleIcon className="h-4 w-4" />
            </span>
            내일 첫 일정{" "}
            <span className="font-bold">
              {scheduleBlockDisplayTitle(tomorrowFirstItem)}{" "}
              {formatMinutesEnglish(toMinutes(tomorrowFirstItem.startsAt, tomorrowFirstItem.endsAt))}
            </span>
            이에요 ({toKoreanTimeLabel(tomorrowFirstItem.startsAt)})
          </div>
        )}

        <button
          type="button"
          onClick={() => router.push(STREAK_RECORD_ROUTE)}
          className="mt-4 text-sm font-semibold text-emerald-700 dark:text-emerald-300"
        >
          전체 기록 보기 →
        </button>

        {shareNotice && (
          <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">{shareNotice}</p>
        )}
      </div>

      <div className="flex items-center gap-3 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handleShare}
          className="rounded-xl bg-white dark:bg-slate-900/70 px-6 py-4 text-base font-bold text-slate-600 dark:text-slate-300"
        >
          친구에게 공유
        </button>
        <button
          type="button"
          onClick={() => router.push(`${CALENDAR_ROUTE}?date=${addDaysIso(todayDateOnly(), 1)}`)}
          className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          내일 일정 보기
        </button>
      </div>
    </div>
  );
}
