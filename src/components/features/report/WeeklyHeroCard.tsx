"use client";

import { useState } from "react";
import Link from "next/link";
import { FlameIcon } from "@/components/ui/icons";
import { formatMinutesEnglish } from "@/lib/duration";
import type { WeeklyDay } from "@/lib/supabase/report";

// 리포트 탭 맨 위 큰 카드 — "이번 주 얼마나 했나"를 한눈에. 예전엔 스트릭·공부 시간·실행률·회복 등 카드 9개가
// 같은 크기로 쌓여서 무엇이 중요한지 안 보였다. 숫자는 공부 시간 하나만 크게 쓰고, 나머지는 한 줄씩.
// 회복·미기록 같은 세부 숫자는 학기 리포트에만 둔다.

// 막대 높이의 기준 — 공부를 조금만 한 주에 10분짜리 막대가 꽉 차 보이지 않게 최소 1시간을 기준으로 잡는다.
const MIN_SCALE_MINUTES = 60;
const CHART_HEIGHT_PX = 72;

function WeeklyBars({ days }: { days: WeeklyDay[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const scale = Math.max(MIN_SCALE_MINUTES, ...days.map((day) => day.minutes));

  return (
    <div className="mt-4" onMouseLeave={() => setActiveIndex(null)}>
      <div className="flex items-end justify-between border-b border-slate-200 dark:border-slate-700" style={{ height: CHART_HEIGHT_PX }}>
        {days.map((day, index) => {
          const height = day.minutes > 0 ? Math.max(4, Math.round((day.minutes / scale) * CHART_HEIGHT_PX)) : 0;
          const label = `${day.weekdayLabel}요일 ${day.isFuture ? "아직 안 옴" : formatMinutesEnglish(day.minutes)}`;
          return (
            // 막대보다 넓은 칸 전체가 눌리는 곳 — 손가락으로 얇은 막대를 맞히지 않아도 된다.
            <button
              key={day.date}
              type="button"
              aria-label={label}
              onMouseEnter={() => setActiveIndex(index)}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex(null)}
              onClick={() => setActiveIndex((current) => (current === index ? null : index))}
              className="relative flex h-full flex-1 items-end justify-center outline-none"
            >
              {activeIndex === index && !day.isFuture && (
                <span className="absolute bottom-full mb-1 whitespace-nowrap rounded-md bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                  {formatMinutesEnglish(day.minutes)}
                </span>
              )}
              {height > 0 && (
                <span
                  className={`block w-5 max-w-6 rounded-t ${
                    day.isToday ? "bg-sky-500 dark:bg-sky-400" : "bg-sky-200 dark:bg-sky-800"
                  }`}
                  style={{ height }}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between">
        {days.map((day) => (
          <span
            key={day.date}
            className={`flex-1 text-center text-xs ${
              day.isToday
                ? "font-bold text-slate-700 dark:text-slate-200"
                : "text-slate-400 dark:text-slate-500"
            }`}
          >
            {day.weekdayLabel}
          </span>
        ))}
      </div>
    </div>
  );
}

export function WeeklyHeroCard({
  rangeLabel,
  studyMinutes,
  comparison,
  executionRate,
  streakDays,
  days,
}: {
  rangeLabel: string;
  studyMinutes: number;
  comparison?: string;
  executionRate: number | null;
  streakDays: number;
  days: WeeklyDay[];
}) {
  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">이번 주 · {rangeLabel}</p>
        <Link
          href="/home/streak"
          aria-label={`${streakDays}일 연속 학습 중, 스트릭 보기`}
          className="flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-600 dark:bg-orange-500/10 dark:text-orange-400"
        >
          <FlameIcon className="h-3.5 w-3.5" />
          {streakDays}일
        </Link>
      </div>

      <p className="mt-2 text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        {formatMinutesEnglish(studyMinutes)}
      </p>
      {comparison && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{comparison}</p>}

      <WeeklyBars days={days} />

      {executionRate !== null && (
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          계획한 공부의 <span className="font-bold text-slate-900 dark:text-slate-50">{Math.round(executionRate * 100)}%</span>를 했어요
        </p>
      )}
    </section>
  );
}
