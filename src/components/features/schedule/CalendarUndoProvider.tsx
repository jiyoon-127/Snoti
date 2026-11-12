"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { restoreRecurringOccurrence, recurringSeriesForBlock, type DeletedRecurringOccurrence } from "@/lib/supabase/recurringEventExceptions";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";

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

// This provider lives in the calendar layout: detail/day/week/month navigation
// shares the current visit. Leaving the calendar unmounts and discards the UI log.
// No localStorage/sessionStorage: old visits must never resurrect undo cards.
export function CalendarUndoProvider({ children }: { children: ReactNode }) {
  const [deletions, setDeletions] = useState<DeletedRecurringOccurrence[]>([]);
  const [revision, setRevision] = useState(0);
  const [restoringIds, setRestoringIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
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

  async function undo(id: string) {
    if (pending.current.has(id)) return;
    pending.current.add(id);
    setRestoringIds(new Set(pending.current));
    setError(null);
    try {
      await restoreRecurringOccurrence(createClient(), id);
      setDeletions((items) => items.filter((item) => item.id !== id));
      setRevision((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "일정을 되돌리지 못했어요. 다시 시도해주세요.");
    } finally {
      pending.current.delete(id);
      setRestoringIds(new Set(pending.current));
    }
  }

  return <CalendarUndoContext.Provider value={{ deletions, revision, restoringIds, error, remember, forgetSeries, undo }}>
    {children}
  </CalendarUndoContext.Provider>;
}

export function useCalendarUndo() {
  const context = useContext(CalendarUndoContext);
  if (!context) throw new Error("CalendarUndoProvider가 필요해요.");
  return context;
}
