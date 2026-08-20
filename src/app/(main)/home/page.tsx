"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { StreakCard } from "@/components/features/home/StreakCard";
import { QuickCheckInCard } from "@/components/features/home/QuickCheckInCard";
import { TodaySchedule } from "@/components/features/home/TodaySchedule";
import { FloatingActionButton } from "@/components/ui/FloatingActionButton";
import { PlusIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { todayDateOnly } from "@/lib/scheduling/format";

// `/home` — 홈 대시보드 (ui_designs/09_home.png)
const USER_NAME = "하루";

function greetingForHour(hour: number): string {
  if (hour < 12) return "좋은 아침이에요";
  if (hour < 18) return "좋은 오후예요";
  return "좋은 저녁이에요";
}

export default function HomePage() {
  const router = useRouter();
  const [greeting, setGreeting] = useState("안녕하세요");
  const [todayItems, setTodayItems] = useState<UiScheduleBlock[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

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
        const result = await loadScheduleBlocks(supabase, { from: today, to: today });
        if (!cancelled) setTodayItems(result);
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
      <div className="px-6 pt-6">
        <p className="text-sm text-slate-500">{greeting}</p>
        <h1 className="text-2xl font-bold text-slate-900">{USER_NAME}님 👋</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="flex flex-col gap-4">
          <StreakCard streakDays={8} minutesToExtend={25} />
          <QuickCheckInCard
            courseLabel="미적분"
            contextLabel="수업 직후 알림"
            question="새 과제 있나요?"
          />

          {loadError && (
            <div className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-600">
              {loadError}
            </div>
          )}
          {!loadError && todayItems === null && (
            <p className="px-1 text-sm text-slate-400">불러오는 중...</p>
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
