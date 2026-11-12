import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { scheduleBlockDisplayTitle, toDateLabel, toTimeRangeLabel } from "@/lib/scheduling/format";

export type DeletedCalendarBlock = UiScheduleBlock & { deletionId: string };

export function DeletedScheduleCard({ block, restoring = false, onUndo }: {
  block: DeletedCalendarBlock;
  restoring?: boolean;
  onUndo: (id: string) => void;
}) {
  return <div className="mb-3 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900" data-deleted-block={block.id}>
    <div className="min-w-0 flex-1 text-slate-500 opacity-50 dark:text-slate-400">
      <p className="text-sm font-bold line-through">{scheduleBlockDisplayTitle(block)}</p>
      <p className="mt-1 text-xs">{toDateLabel(block.startsAt)} · {toTimeRangeLabel(block.startsAt, block.endsAt)}</p>
      <p className="mt-1 text-xs">삭제됨 · 이 시간은 비어 있어요</p>
    </div>
    <button type="button" disabled={restoring} onClick={() => onUndo(block.deletionId)}
      aria-label={`${scheduleBlockDisplayTitle(block)} 삭제 되돌리기`}
      className="min-h-11 shrink-0 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-sky-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-400">
      {restoring ? "복원 중…" : "되돌리기"}
    </button>
  </div>;
}
