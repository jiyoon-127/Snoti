"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { logRebalanceChoice } from "@/lib/supabase/pilotEvents";
import {
  dismissMissedStudyBlocks,
  loadMissedStudyBlocks,
  type MissedStudySummary,
} from "@/lib/supabase/missedStudy";
import { completeScheduleBlockWithoutFocus } from "@/lib/supabase/scheduleBlocks";
import { toDateLabel, toTimeRangeLabel, withCourseBracket } from "@/lib/scheduling/format";

// 처음에 보여줄 개수 — 넘치면 "외 N개 더 보기"로 펼친다.
const VISIBLE_LIMIT = 3;

// 시간이 지나도록 안 한 공부 일정이 있으면 홈 위쪽에서 "다시 배치할까요?"라고 묻는다.
// 다시 배치하기 → /home/missed 확인 화면, 그냥 두기 → 미완료로만 표시하고 카드를 닫는다.
// 스노티를 안 켜고 따로 했다면 항목 옆 "완료"로 바로 완료 처리할 수 있다.
export function MissedStudyCard() {
  const [blocks, setBlocks] = useState<MissedStudySummary[]>([]);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  async function handleComplete(blockId: string) {
    setCompletingId(blockId);
    setError(null);
    try {
      const supabase = createClient();
      await completeScheduleBlockWithoutFocus(supabase, blockId);
      await logRebalanceChoice(supabase, "missed", "completed");
      setBlocks((current) => current.filter((block) => block.id !== blockId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "완료로 표시하지 못했어요.");
    } finally {
      setCompletingId(null);
    }
  }

  async function handleDismiss() {
    setIsDismissing(true);
    setError(null);
    try {
      const supabase = createClient();
      await dismissMissedStudyBlocks(
        supabase,
        blocks.map((block) => block.id)
      );
      await logRebalanceChoice(supabase, "missed", "dismissed", blocks.length);
      setBlocks([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "처리하지 못했어요.");
      setIsDismissing(false);
    }
  }

  if (blocks.length === 0) return null;

  const visibleBlocks = isExpanded ? blocks : blocks.slice(0, VISIBLE_LIMIT);
  const hiddenCount = blocks.length - visibleBlocks.length;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
      <p className="text-base font-bold text-slate-900 dark:text-slate-50">
        못 한 공부 일정 {blocks.length}개가 있어요
      </p>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        마감 전 빈 시간으로 다시 배치할 수 있어요. 따로 했다면 완료를 눌러주세요
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {visibleBlocks.map((block) => (
          <li key={block.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                {withCourseBracket(block.courseName, block.title)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {toDateLabel(block.startsAt)} {toTimeRangeLabel(block.startsAt, block.endsAt)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleComplete(block.id)}
              disabled={completingId !== null || isDismissing}
              className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-700 disabled:opacity-60 dark:border-amber-500/40 dark:bg-slate-800 dark:text-amber-300"
            >
              {completingId === block.id ? "저장 중..." : "완료"}
            </button>
          </li>
        ))}
      </ul>
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          className="mt-2 text-sm font-semibold text-slate-500 dark:text-slate-400"
        >
          외 {hiddenCount}개 더 보기
        </button>
      )}
      {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={handleDismiss}
          disabled={isDismissing || completingId !== null}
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
