import { SparkleIcon } from "@/components/ui/icons";
import type { SplitSession } from "@/components/features/quickadd/types";

export function SplitTimelineCard({ sessions }: { sessions: SplitSession[] }) {
  return (
    <div className="rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
        <SparkleIcon className="h-4 w-4" />
        빈 시간을 나눠 배치했어요
      </p>
      <div className="mt-3 flex flex-col">
        {sessions.map((session, index) => (
          <div key={session.order} className="flex gap-3">
            <div className="flex w-2 flex-col items-center">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sky-500" />
              {index < sessions.length - 1 && (
                <span className="w-px flex-1 bg-sky-200 dark:bg-sky-500/20" />
              )}
            </div>
            <div className={index < sessions.length - 1 ? "pb-4" : ""}>
              <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                {session.dateLabel} · {session.timeRangeLabel}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">{session.note}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
