"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { WeekCheckRow } from "@/components/features/streak/WeekCheckRow";
import { FlameIcon, SparkleIcon } from "@/components/ui/icons";

// `/home/streak` — 스트릭 상세 (ui_designs/14_streak.png)
const STREAK_DAYS = 12;
const YESTERDAY_STREAK_DAYS = 11;
const NEXT_TASK_LABEL = "심리학 발표 준비 1시간";
const NEXT_TASK_TIME = "오후 4시";
const CALENDAR_ROUTE = "/home/calendar";
const STREAK_RECORD_ROUTE = "/semester/streak-record";

export default function StreakDetailPage() {
  const router = useRouter();
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  async function handleShare() {
    const shareData = {
      title: "Snoti 스트릭",
      text: `${STREAK_DAYS}일 연속 학습 중이에요! 🔥`,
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

  return (
    <div
      className="flex flex-1 flex-col"
      style={{
        background:
          "linear-gradient(to bottom, #dcfce7 0%, #f0fdf4 45%, #ffffff 75%)",
      }}
    >
      <div className="flex flex-1 flex-col items-center px-6 pt-10 text-center">
        <span className="flex h-24 w-24 items-center justify-center rounded-full bg-emerald-400 text-white">
          <FlameIcon className="h-11 w-11" />
        </span>
        <p className="mt-4 text-base text-emerald-700">연속 학습</p>
        <p className="mt-1 text-6xl font-bold text-slate-900">
          {STREAK_DAYS}
          <span className="text-3xl text-emerald-600">일</span>
        </p>
        <p className="mt-2 text-sm text-emerald-700">
          +1일 — 어제({YESTERDAY_STREAK_DAYS}일)보다 1일 더
        </p>

        <div className="mt-6 w-full">
          <WeekCheckRow />
        </div>

        <div className="mt-4 w-full rounded-2xl bg-sky-50 px-4 py-3 text-left text-sm text-slate-700">
          <span className="mr-1 inline-flex align-middle text-sky-400">
            <SparkleIcon className="h-4 w-4" />
          </span>
          내일 첫 일정 <span className="font-bold">{NEXT_TASK_LABEL}</span>이에요 (
          {NEXT_TASK_TIME})
        </div>

        <button
          type="button"
          onClick={() => router.push(STREAK_RECORD_ROUTE)}
          className="mt-4 text-sm font-semibold text-emerald-700"
        >
          전체 기록 보기 →
        </button>

        {shareNotice && (
          <p className="mt-3 text-xs text-slate-400">{shareNotice}</p>
        )}
      </div>

      <div className="flex items-center gap-3 px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={handleShare}
          className="rounded-2xl bg-white/70 px-6 py-4 text-base font-bold text-slate-600"
        >
          친구에게 공유
        </button>
        <button
          type="button"
          onClick={() => router.push(CALENDAR_ROUTE)}
          className="flex-1 rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          내일 일정 보기
        </button>
      </div>
    </div>
  );
}
