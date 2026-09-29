"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SparkleIcon, MicIcon } from "@/components/ui/icons";

export function QuickCheckInCard({
  courseLabel,
  contextLabel,
  question,
}: {
  courseLabel: string;
  contextLabel: string;
  question: string;
}) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="rounded-xl border border-sky-100 dark:border-sky-500/20 bg-sky-50 dark:bg-sky-500/10 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
          <SparkleIcon className="h-4 w-4 shrink-0" />
          {courseLabel} · {contextLabel}
        </p>
        <span className="shrink-0 rounded-full bg-sky-100 dark:bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-600 dark:text-sky-400">
          확인 필요
        </span>
      </div>
      <p className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">{question}</p>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => router.push("/ai")}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
        >
          <MicIcon className="h-4 w-4" />
          음성
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-xl border border-sky-200 dark:border-sky-500/40 px-4 py-3 text-sm font-semibold text-sky-600 dark:text-sky-400"
        >
          없었어요
        </button>
      </div>
    </div>
  );
}
