"use client";

import { useRouter } from "next/navigation";

export function StreakCard({
  streakDays,
  minutesToExtend,
  todayCompleted = false,
}: {
  streakDays: number;
  minutesToExtend: number;
  todayCompleted?: boolean;
}) {
  const router = useRouter();

  return (
    <div className="flex items-center justify-between rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-lg font-bold text-white">
          {streakDays}
        </span>
        <div>
          <p className="text-base font-bold text-slate-900 dark:text-slate-50">
            {streakDays}일 연속 학습 중
          </p>
          <p className="text-sm text-emerald-600 dark:text-emerald-400">
            {todayCompleted
              ? "오늘 학습을 완료했어요 🔥"
              : `오늘 ${minutesToExtend}분 집중하면 ${streakDays + 1}일째`}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => router.push("/home/streak")}
        className="shrink-0 rounded-full bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400 shadow-sm"
      >
        스트릭
      </button>
    </div>
  );
}
