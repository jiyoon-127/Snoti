"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { StreakCard } from "@/components/features/home/StreakCard";
import { QuickCheckInCard } from "@/components/features/home/QuickCheckInCard";
import { FatigueCheckinCard } from "@/components/features/home/FatigueCheckinCard";
import { TodaySchedule } from "@/components/features/home/TodaySchedule";
import { FloatingActionButton } from "@/components/ui/FloatingActionButton";
import { PlusIcon, SettingsIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { loadStreakInfo, type StreakInfo } from "@/lib/supabase/streak";
import { loadProfile } from "@/lib/supabase/profile";
import { loadTodayCheckin, saveTodayCheckin } from "@/lib/supabase/checkins";
import { todayDateOnly } from "@/lib/scheduling/format";

// `/home` — 홈 대시보드 (ui_designs/09_home.png)
const DEFAULT_USER_NAME = "하루";
const SETTINGS_ROUTE = "/settings";
// 오늘 몇 분 집중해야 스트릭이 늘어나는지 알려주는 문구용 기본값 —
// 특정 과제에 매이지 않은 일반적인 안내 문구라 실데이터로 대체할 지표가 없어 고정값을 유지한다.
const DEFAULT_MINUTES_TO_EXTEND = 25;

function greetingForHour(hour: number): string {
  if (hour < 12) return "좋은 아침이에요";
  if (hour < 18) return "좋은 오후예요";
  return "좋은 저녁이에요";
}

export default function HomePage() {
  const router = useRouter();
  const [greeting, setGreeting] = useState("안녕하세요");
  const [userName, setUserName] = useState(DEFAULT_USER_NAME);
  const [todayItems, setTodayItems] = useState<UiScheduleBlock[] | null>(null);
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasCheckedInToday, setHasCheckedInToday] = useState(false);

  useEffect(() => {
    // 서버 렌더 시점과 사용자의 실제 로컬 시각이 다를 수 있어, 하이드레이션 불일치를 피하려고
    // 마운트 후 클라이언트에서만 인사말을 계산한다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGreeting(greetingForHour(new Date().getHours()));
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const today = todayDateOnly();
        const [scheduleResult, streakResult, profile, todayCheckin] = await Promise.all([
          loadScheduleBlocks(supabase, { from: today, to: today }),
          loadStreakInfo(supabase),
          loadProfile(supabase),
          loadTodayCheckin(supabase),
        ]);
        if (!cancelled) {
          setTodayItems(scheduleResult);
          setStreak(streakResult);
          if (profile?.displayName) setUserName(profile.displayName);
          setHasCheckedInToday(todayCheckin !== null);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "오늘 일정을 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-6 pt-6">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">{greeting}</p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">{userName}님 👋</h1>
        </div>
        <button
          type="button"
          onClick={() => router.push(SETTINGS_ROUTE)}
          aria-label="설정"
          className="shrink-0 text-slate-400 dark:text-slate-500"
        >
          <SettingsIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="flex flex-col gap-4">
          {streak && (
            <StreakCard
              streakDays={streak.currentStreakDays}
              minutesToExtend={DEFAULT_MINUTES_TO_EXTEND}
              todayCompleted={streak.last7Days.at(-1)?.active ?? false}
            />
          )}
          <QuickCheckInCard
            courseLabel="미적분"
            contextLabel="수업 직후 알림"
            question="새 과제 있나요?"
          />
          {!hasCheckedInToday && (
            <FatigueCheckinCard
              onSubmit={async (score) => {
                const supabase = createClient();
                await saveTodayCheckin(supabase, score);
                setHasCheckedInToday(true);
              }}
            />
          )}

          {loadError && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {loadError}
            </div>
          )}
          {!loadError && todayItems === null && (
            <p className="px-1 text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
          )}
          {!loadError && todayItems !== null && <TodaySchedule items={todayItems} />}
        </div>
      </div>

      <FloatingActionButton onClick={() => router.push("/ai")} label="빠른 추가">
        <PlusIcon className="h-6 w-6" />
      </FloatingActionButton>
    </div>
  );
}
