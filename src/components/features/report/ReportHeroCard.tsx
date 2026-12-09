"use client";

import { useState } from "react";
import Link from "next/link";
import { FlameIcon } from "@/components/ui/icons";
import { formatMinutesEnglish } from "@/lib/duration";

// 리포트 맨 위 큰 카드 — 리포트 탭(이번 주, 요일 막대)과 학기 리포트(이번 학기, 주별 막대)가 같이 쓴다.
// 예전엔 스트릭·공부 시간·실행률·회복 등 카드 여러 개가 같은 크기로 쌓여서 무엇이 중요한지 안 보였다.
// 숫자는 공부 시간 하나만 크게 쓰고, 나머지는 한 줄씩. 세부 숫자는 학기 리포트의 "자세히" 카드에 둔다.

export type MinuteBar = {
  key: string;
  axisLabel: string; // 막대 아래 글자 — 칸이 좁으면 일부만 채운다("" = 표시 안 함)
  ariaName: string; // "수요일", "5주차"
  minutes: number;
  isCurrent: boolean; // 오늘·이번 주 — 진한 색
  isFuture: boolean; // 아직 안 옴 — 막대 없음
};

// 막대 높이의 기준 — 공부를 조금만 한 기간에 10분짜리 막대가 꽉 차 보이지 않게 최소 1시간을 기준으로 잡는다.
const MIN_SCALE_MINUTES = 60;
const CHART_HEIGHT_PX = 72;

function MinuteBars({ bars }: { bars: MinuteBar[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const scale = Math.max(MIN_SCALE_MINUTES, ...bars.map((bar) => bar.minutes));
  // 막대가 많으면(학기 주별 ~16개) 얇게 — 막대는 24px을 넘지 않고, 남는 폭은 여백으로 둔다.
  const barWidth = bars.length > 10 ? "w-2.5" : "w-5";

  return (
    <div className="mt-4" onMouseLeave={() => setActiveIndex(null)}>
      <div
        className="flex items-end justify-between border-b border-slate-200 dark:border-slate-700"
        style={{ height: CHART_HEIGHT_PX }}
      >
        {bars.map((bar, index) => {
          const height = bar.minutes > 0 ? Math.max(4, Math.round((bar.minutes / scale) * CHART_HEIGHT_PX)) : 0;
          return (
            // 막대보다 넓은 칸 전체가 눌리는 곳 — 손가락으로 얇은 막대를 맞히지 않아도 된다.
            <button
              key={bar.key}
              type="button"
              aria-label={`${bar.ariaName} ${bar.isFuture ? "아직 안 옴" : formatMinutesEnglish(bar.minutes)}`}
              onMouseEnter={() => setActiveIndex(index)}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex(null)}
              onClick={() => setActiveIndex((current) => (current === index ? null : index))}
              className="relative flex h-full flex-1 items-end justify-center outline-none"
            >
              {activeIndex === index && !bar.isFuture && (
                <span className="absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                  {bars.length > 10 ? `${bar.ariaName} ` : ""}
                  {formatMinutesEnglish(bar.minutes)}
                </span>
              )}
              {height > 0 && (
                <span
                  className={`block ${barWidth} rounded-t ${
                    bar.isCurrent ? "bg-sky-500 dark:bg-sky-400" : "bg-sky-200 dark:bg-sky-800"
                  }`}
                  style={{ height }}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between">
        {bars.map((bar) => (
          <span
            key={bar.key}
            className={`flex-1 whitespace-nowrap text-center text-xs ${
              bar.isCurrent ? "font-bold text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-500"
            }`}
          >
            {bar.axisLabel}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ReportHeroCard({
  periodLabel,
  studyMinutes,
  subLine,
  executionRate,
  unrecordedCount,
  streak,
  bars,
}: {
  periodLabel: string;
  studyMinutes: number;
  subLine?: string;
  executionRate: number | null;
  unrecordedCount?: number; // 주간 리포트만 넘긴다 — 학기 리포트는 "자세히" 카드에 같은 설명이 있다.
  streak: { label: string; ariaLabel: string };
  bars: MinuteBar[];
}) {
  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-semibold text-slate-500 dark:text-slate-400">{periodLabel}</p>
        <Link
          href="/home/streak"
          aria-label={streak.ariaLabel}
          className="flex shrink-0 items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-600 dark:bg-orange-500/10 dark:text-orange-400"
        >
          <FlameIcon className="h-3.5 w-3.5" />
          {streak.label}
        </Link>
      </div>

      <p className="mt-2 text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        {formatMinutesEnglish(studyMinutes)}
      </p>
      {subLine && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subLine}</p>}

      <MinuteBars bars={bars} />

      {executionRate !== null && (
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          계획한 공부의 <span className="font-bold text-slate-900 dark:text-slate-50">{Math.round(executionRate * 100)}%</span>를
          했어요
        </p>
      )}
      {/* 완료·미완료 표시 없이 지나간 공부는 실행률 계산에서 빠진다 — 숫자가 높게 보이는 이유를 바로 옆에서 알려준다.
          전부 표시가 없어 실행률이 아예 없을 때도, 표시하면 실행률이 나온다는 걸 알려준다. */}
      {unrecordedCount !== undefined && unrecordedCount > 0 && (
        <p className={`${executionRate !== null ? "mt-1" : "mt-4"} text-xs leading-5 text-slate-400 dark:text-slate-500`}>
          {executionRate !== null
            ? `표시 안 한 공부 ${unrecordedCount}개는 빼고 계산했어요. 캘린더에서 지난 공부를 눌러 표시할 수 있어요`
            : `지난 공부 ${unrecordedCount}개가 아직 표시되지 않았어요. 캘린더에서 눌러 표시하면 실행률이 나와요`}
        </p>
      )}
    </section>
  );
}
