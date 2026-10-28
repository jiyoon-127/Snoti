"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { countMissedStudyBlocks, dismissMissedStudyBlocks } from "@/lib/supabase/missedStudy";

// 시간이 지나도록 안 한 공부 일정이 있으면 홈 위쪽에서 "다시 배치할까요?"라고 묻는다.
// 다시 배치하기 → /home/missed 확인 화면, 그냥 두기 → 미완료로만 표시하고 카드를 닫는다.
export function MissedStudyCard() {
  const [count, setCount] = useState(0);
  const [isDismissing, setIsDismissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    countMissedStudyBlocks(createClient())
      .then((next) => {
        if (!cancelled) setCount(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleDismiss() {
    setIsDismissing(true);
    try {
      await dismissMissedStudyBlocks(createClient());
      setCount(0);
    } catch {
      setIsDismissing(false);
    }
  }

  if (count === 0) return null;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
      <p className="text-base font-bold text-slate-900 dark:text-slate-50">못 한 공부 일정 {count}개가 있어요</p>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        마감 전 빈 시간으로 다시 배치할 수 있어요
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={handleDismiss}
          disabled={isDismissing}
          className="flex-1 rounded-lg bg-white py-2.5 text-sm font-bold text-slate-500 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-300"
        >
          {isDismissing ? "처리 중..." : "그냥 두기"}
        </button>
        <Link
          href="/home/missed"
          className="flex-1 rounded-lg bg-amber-500 py-2.5 text-center text-sm font-bold text-white"
        >
          다시 배치하기
        </Link>
      </div>
    </div>
  );
}
