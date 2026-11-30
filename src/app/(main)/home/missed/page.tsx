"use client";

import { afterStudySave } from "@/lib/google-calendar/client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useShowPlacementReasons } from "@/hooks/useShowPlacementReasons";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { logRebalanceChoice } from "@/lib/supabase/pilotEvents";
import { previewMissedRebalance, confirmMissedRebalance } from "@/lib/supabase/missedStudy";
import type { StudyBlockMovePreview } from "@/lib/supabase/studyBlockMoves";
import { toDateLabel, toTimeRangeLabel, withCourseBracket } from "@/lib/scheduling/format";

// `/home/missed` — 못 한 공부 일정 다시 배치 확인 화면 (홈의 MissedStudyCard에서 들어온다).
const HOME_ROUTE = "/home";

export default function MissedStudyPage() {
  const router = useRouter();
  // 배치 이유 표시 여부 — 지금은 모두에게 보여준다(A/B 실험은 접음, useShowPlacementReasons 참고).
  const showReasons = useShowPlacementReasons();
  const [preview, setPreview] = useState<StudyBlockMovePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    previewMissedRebalance(createClient())
      .then((result) => {
        if (!cancelled) setPreview(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "다시 배치할 곳을 계산하지 못했어요.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleConfirm() {
    if (!preview) return;
    setIsSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      await confirmMissedRebalance(supabase, preview);
      await logRebalanceChoice(supabase, "missed", "rebalanced", preview.moves.length);
      router.push(await afterStudySave(HOME_ROUTE));
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장하지 못했어요.");
      setIsSaving(false);
    }
  }

  if (!preview && !error) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const isEmpty = preview && preview.moves.length + preview.stuck.length + preview.expired.length === 0;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          aria-label="뒤로"
          className="mt-1 text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">못 한 공부 다시 배치</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">마감 전 빈 시간으로 옮길게요</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        {isEmpty && <p className="text-sm text-slate-500 dark:text-slate-400">다시 배치할 공부가 없어요.</p>}

        {preview && preview.moves.length > 0 && (
          <div className="flex flex-col gap-2">
            {preview.moves.map(({ block, placed }) => (
              <div key={block.id} className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
                <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                  {withCourseBracket(block.courseName, block.title)}
                </p>
                <p className="mt-1 text-sm text-slate-400 line-through dark:text-slate-500">
                  {toDateLabel(block.startsAt)} {toTimeRangeLabel(block.startsAt, block.endsAt)}
                </p>
                {placed.map((session) => (
                  <p key={session.startsAt} className="text-sm font-semibold text-sky-600 dark:text-sky-400">
                    → {toDateLabel(session.startsAt)} {toTimeRangeLabel(session.startsAt, session.endsAt)}
                  </p>
                ))}
                {showReasons && placed.length > 0 && placed[0].reasons.length > 0 && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {placed[0].reasons.map((reason) => reason.description).join(" · ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {preview && preview.expired.length > 0 && (
          <div className="mt-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <p className="font-semibold">마감이 지나서 옮기지 않을게요</p>
            {preview.expired.map((block) => (
              <p key={block.id} className="mt-1">
                · {withCourseBracket(block.courseName, block.title)}
              </p>
            ))}
          </div>
        )}

        {preview && preview.stuck.length > 0 && (
          <div className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
            <p className="font-semibold">마감 전에 빈 시간이 부족해서 못 옮겼어요</p>
            {preview.stuck.map((block) => (
              <p key={block.id} className="mt-1">
                · {withCourseBracket(block.courseName, block.title)}
              </p>
            ))}
            <p className="mt-1">과제 상세의 &quot;공부 시간 잡기&quot;에서 직접 골라주세요.</p>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
            {error}
          </div>
        )}
      </div>

      {preview && !isEmpty && (
        <div className="px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSaving}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isSaving ? "저장 중..." : preview.moves.length > 0 ? "이대로 다시 배치" : "확인 (못 한 걸로 표시)"}
          </button>
        </div>
      )}
    </div>
  );
}
