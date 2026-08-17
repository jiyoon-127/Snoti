"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SparkleIcon, CheckIcon, ChevronLeftIcon, ArrowDownIcon } from "@/components/ui/icons";

// `/home/calendar/rebalance` — 일정 재배치 (ui_designs/18_rebalance.png)
const TASK_LABEL = "자료구조 과제";
const DAYS_LEFT = 4;
const CALENDAR_ROUTE = "/home/calendar";
const RESOLVED_CALENDAR_ROUTE = "/home/calendar?resolved=1";
const REGENERATE_DELAY_MS = 900;

const NEW_SESSIONS = [
  { dateLabel: "5/14 목", relativeLabel: "내일", title: "자료구조 과제 1차 · 1h", timeRangeLabel: "16:00 — 17:00" },
  { dateLabel: "5/15 금", relativeLabel: "모레", title: "자료구조 과제 2차 · 1h", timeRangeLabel: "15:00 — 16:00" },
];

export default function CalendarRebalancePage() {
  const router = useRouter();
  const [isRegenerating, setIsRegenerating] = useState(false);

  function handleRegenerate() {
    setIsRegenerating(true);
    setTimeout(() => setIsRegenerating(false), REGENERATE_DELAY_MS);
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-6 pt-6">
        <button
          type="button"
          onClick={() => router.push(CALENDAR_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">일정 재배치</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {TASK_LABEL} · D-{DAYS_LEFT}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <p className="text-sm font-semibold text-slate-500">기존 일정</p>
        <div className="mt-2 rounded-2xl border border-dashed border-slate-200 p-4">
          <div className="flex items-center gap-4">
            <span className="w-14 shrink-0 text-sm text-slate-300">
              오늘
              <br />
              16:00
            </span>
            <div>
              <p className="text-base text-slate-400 line-through">
                {TASK_LABEL} · 2시간
              </p>
              <p className="text-sm font-semibold text-rose-400">
                저녁 약속과 충돌
              </p>
            </div>
          </div>
        </div>

        <div className="my-3 flex justify-center text-sky-400">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-50">
            <ArrowDownIcon className="h-4 w-4" />
          </span>
        </div>

        <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600">
          <SparkleIcon className="h-4 w-4" />
          AI 재배치안
        </p>
        <div className="mt-2 flex flex-col gap-2">
          {NEW_SESSIONS.map((session) => (
            <div
              key={session.dateLabel}
              className="flex items-center gap-4 rounded-2xl bg-sky-50 p-4"
            >
              <span className="w-14 shrink-0 text-center">
                <span className="block text-sm font-bold text-sky-600">
                  {session.dateLabel}
                </span>
                <span className="block text-xs text-slate-400">
                  {session.relativeLabel}
                </span>
              </span>
              <div>
                <p className="text-base font-bold text-slate-900">
                  {session.title}
                </p>
                <p className="text-sm text-slate-500">{session.timeRangeLabel}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckIcon className="h-4 w-4 shrink-0" />
          마감일까지 {DAYS_LEFT}일 남음. 빈 시간 활용
        </div>
      </div>

      <div className="flex flex-col gap-3 px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(RESOLVED_CALENDAR_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          이대로 확정
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isRegenerating}
            className="flex-1 rounded-2xl bg-slate-100 py-4 text-base font-bold text-slate-500 disabled:opacity-60"
          >
            {isRegenerating ? "재배치 중..." : "다시 배치"}
          </button>
          <button
            type="button"
            onClick={() => router.push(CALENDAR_ROUTE)}
            className="flex-1 rounded-2xl border border-slate-200 py-4 text-base font-bold text-slate-600"
          >
            직접 수정
          </button>
        </div>
      </div>
    </div>
  );
}
