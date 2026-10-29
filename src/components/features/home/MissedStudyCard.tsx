"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  dismissMissedStudyBlocks,
  loadMissedStudyBlocks,
  type MissedStudySummary,
} from "@/lib/supabase/missedStudy";
import { toDateLabel, toTimeRangeLabel, withCourseBracket } from "@/lib/scheduling/format";

// 카드에 바로 보여줄 개수 — 넘치면 "외 N개"로 줄인다(전체 목록은 /home/missed에서).
const VISIBLE_LIMIT = 3;

// 시간이 지나도록 안 한 공부 일정이 있으면 홈 위쪽에서 "다시 배치할까요?"라고 묻는다.
// 다시 배치하기 → /home/missed 확인 화면, 그냥 두기 → 미완료로만 표시하고 카드를 닫는다.
export function MissedStudyCard() {
  const [blocks, setBlocks] = useState<MissedStudySummary[]>([]);
  const [isDismissing, setIsDismissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadMissedStudyBlocks(createClient())
      .then((next) => {
        if (!cancelled) setBlocks(next);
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
      setBlocks([]);
    } catch {
      setIsDismissing(false);
    }
  }

  if (blocks.length === 0) return null;

  const hiddenCount = blocks.length - VISIBLE_LIMIT;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
      <p className="text-base font-bold text-slate-900 dark:text-slate-50">
        못 한 공부 일정 {blocks.length}개가 있어요
      </p>
      <ul className="mt-2 flex flex-col gap-1">
        {blocks.slice(0, VISIBLE_LIMIT).map((block) => (
          <li key={block.id} className="text-sm text-slate-700 dark:text-slate-200">
            <span className="font-semibold">· {withCourseBracket(block.courseName, block.title)}</span>
            <span className="ml-1 text-slate-500 dark:text-slate-400">
              {toDateLabel(block.startsAt)} {toTimeRangeLabel(block.startsAt, block.endsAt)}
            </span>
          </li>
        ))}
        {hiddenCount > 0 && (
          <li className="text-sm text-slate-500 dark:text-slate-400">외 {hiddenCount}개</li>
        )}
      </ul>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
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
