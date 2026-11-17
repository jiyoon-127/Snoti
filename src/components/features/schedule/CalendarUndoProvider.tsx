"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  previewRestoreOverlap,
  restoreRecurringOccurrence,
  restoreWithOverlap,
  recurringSeriesForBlock,
  RestoreConflictError,
  type DeletedRecurringOccurrence,
  type RestoreOverlapPlan,
} from "@/lib/supabase/recurringEventExceptions";
import { logRebalanceChoice } from "@/lib/supabase/pilotEvents";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { scheduleBlockDisplayTitle, toDateLabel, toTimeRangeLabel, withCourseBracket } from "@/lib/scheduling/format";

type CalendarUndoState = {
  deletions: DeletedRecurringOccurrence[];
  revision: number;
  restoringIds: Set<string>;
  error: string | null;
  remember: (deletion: DeletedRecurringOccurrence) => void;
  forgetSeries: (block: UiScheduleBlock) => void;
  undo: (id: string) => Promise<void>;
};
const CalendarUndoContext = createContext<CalendarUndoState | null>(null);

// 되돌리려는 시간에 다른 일정이 있을 때 띄우는 확인 창의 내용.
type PendingOverlap = { id: string; plan: RestoreOverlapPlan };

// This provider lives in the calendar layout: detail/day/week/month navigation
// shares the current visit. Leaving the calendar unmounts and discards the UI log.
// No localStorage/sessionStorage: old visits must never resurrect undo cards.
export function CalendarUndoProvider({ children }: { children: ReactNode }) {
  const [deletions, setDeletions] = useState<DeletedRecurringOccurrence[]>([]);
  const [revision, setRevision] = useState(0);
  const [restoringIds, setRestoringIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [overlap, setOverlap] = useState<PendingOverlap | null>(null);
  const pending = useRef(new Set<string>());

  function remember(deletion: DeletedRecurringOccurrence) {
    setDeletions((items) => [...items.filter((item) => item.id !== deletion.id), deletion]);
    setRevision((value) => value + 1);
    setError(null);
  }

  function forgetSeries(block: UiScheduleBlock) {
    const series = recurringSeriesForBlock(block);
    setDeletions((items) => items.filter((item) => !item.blocks.some((saved) => {
      const candidate = recurringSeriesForBlock(saved);
      return candidate?.id === series?.id && candidate?.kind === series?.kind;
    })));
    setRevision((value) => value + 1);
  }

  async function runRestore(id: string, restore: () => Promise<void>) {
    if (pending.current.has(id)) return;
    pending.current.add(id);
    setRestoringIds(new Set(pending.current));
    setError(null);
    try {
      await restore();
      setDeletions((items) => items.filter((item) => item.id !== id));
      setRevision((value) => value + 1);
    } catch (cause) {
      if (!(cause instanceof RestoreConflictError)) {
        setError(cause instanceof Error ? cause.message : "일정을 되돌리지 못했어요. 다시 시도해주세요.");
        return;
      }
      // 그 시간에 다른 일정이 생겨서 멈췄다 — 겹친 공부를 어디로 옮길지 계산해 확인 창을 띄운다.
      const deletion = deletions.find((item) => item.id === id);
      try {
        if (!deletion) throw cause;
        setOverlap({ id, plan: await previewRestoreOverlap(createClient(), deletion.blocks) });
      } catch {
        setError(cause.message);
      }
    } finally {
      pending.current.delete(id);
      setRestoringIds(new Set(pending.current));
    }
  }

  function undo(id: string) {
    return runRestore(id, () => restoreRecurringOccurrence(createClient(), id));
  }

  // "되돌리고 공부 옮기기" / "그래도 되돌리기" — 겹쳐도 되돌리고, 겹친 공부는 미리 보여준 대로 옮긴다.
  async function confirmOverlap() {
    if (!overlap) return;
    const { id, plan } = overlap;
    setOverlap(null);
    const supabase = createClient();
    await runRestore(id, () => restoreWithOverlap(supabase, id, plan));
    if (plan.moves.length > 0) await logRebalanceChoice(supabase, "restore_conflict", "moved_study", plan.moves.length);
  }

  async function cancelOverlap() {
    if (!overlap) return;
    const { plan } = overlap;
    setOverlap(null);
    if (plan.moves.length > 0) await logRebalanceChoice(createClient(), "restore_conflict", "kept", plan.moves.length);
  }

  return <CalendarUndoContext.Provider value={{ deletions, revision, restoringIds, error, remember, forgetSeries, undo }}>
    {children}
    {overlap && <RestoreOverlapDialog plan={overlap.plan} onConfirm={confirmOverlap} onCancel={cancelOverlap} />}
  </CalendarUndoContext.Provider>;
}

function RestoreOverlapDialog({ plan, onConfirm, onCancel }: {
  plan: RestoreOverlapPlan;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const hasMoves = plan.moves.length > 0;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="restore-overlap-title"
        onClick={(event) => event.stopPropagation()}
        className="max-h-[80vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 dark:bg-slate-900"
      >
        <h2 id="restore-overlap-title" className="text-lg font-bold text-slate-900 dark:text-slate-50">
          이 시간에 다른 일정이 있어요
        </h2>
        {hasMoves && (
          <>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">겹치는 공부는 이렇게 옮길게요</p>
            <div className="mt-2 flex flex-col gap-2">
              {plan.moves.map(({ block, placed }) => (
                <div key={block.id} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    {withCourseBracket(block.courseName, block.title)}
                  </p>
                  <p className="text-xs text-slate-400 line-through dark:text-slate-500">
                    {toDateLabel(block.startsAt)} {toTimeRangeLabel(block.startsAt, block.endsAt)}
                  </p>
                  {placed.map((session) => (
                    <p key={session.startsAt} className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                      → {toDateLabel(session.startsAt)} {toTimeRangeLabel(session.startsAt, session.endsAt)}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
        {plan.staying.length > 0 && (
          <>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">이 일정은 겹친 채로 남아요</p>
            <div className="mt-2 flex flex-col gap-1">
              {plan.staying.map((block) => (
                <p key={block.id} className="text-xs text-amber-700 dark:text-amber-300">
                  · {scheduleBlockDisplayTitle(block)} ({toTimeRangeLabel(block.startsAt, block.endsAt)})
                </p>
              ))}
            </div>
          </>
        )}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            autoFocus
            className="flex-1 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
          >
            {hasMoves ? "되돌리고 공부 옮기기" : "그래도 되돌리기"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useCalendarUndo() {
  const context = useContext(CalendarUndoContext);
  if (!context) throw new Error("CalendarUndoProvider가 필요해요.");
  return context;
}
