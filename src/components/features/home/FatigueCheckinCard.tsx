"use client";

import { useState } from "react";
import { SparkleIcon } from "@/components/ui/icons";

const FATIGUE_SCALE = [
  { score: 1, emoji: "😄", label: "쌩쌩해요" },
  { score: 2, emoji: "🙂", label: "괜찮아요" },
  { score: 3, emoji: "😐", label: "보통이에요" },
  { score: 4, emoji: "😮‍💨", label: "지쳤어요" },
  { score: 5, emoji: "🥱", label: "많이 지쳤어요" },
];

export function FatigueCheckinCard({
  onSubmit,
}: {
  onSubmit: (score: number) => Promise<void>;
}) {
  const [selectedScore, setSelectedScore] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSelect(score: number) {
    if (isSaving) return;
    setSelectedScore(score);
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await onSubmit(score);
    } catch (error) {
      setSelectedScore(null);
      setErrorMessage(
        error instanceof Error ? error.message : "체크인을 저장하지 못했어요."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-sky-100 dark:border-sky-500/20 bg-sky-50 dark:bg-sky-500/10 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
        <SparkleIcon className="h-4 w-4 shrink-0" />
        오늘 컨디션 어때요?
      </p>
      <div className="mt-3 flex items-center justify-between gap-2">
        {FATIGUE_SCALE.map(({ score, emoji, label }) => (
          <button
            key={score}
            type="button"
            disabled={isSaving}
            onClick={() => handleSelect(score)}
            aria-label={label}
            className={
              selectedScore === score
                ? "flex flex-1 flex-col items-center gap-1 rounded-xl bg-sky-500 py-2.5 text-white"
                : "flex flex-1 flex-col items-center gap-1 rounded-xl bg-white dark:bg-slate-900 py-2.5"
            }
          >
            <span className="text-xl">{emoji}</span>
            <span className="text-[11px] font-semibold">{score}</span>
          </button>
        ))}
      </div>
      {errorMessage && (
        <p className="mt-2 text-xs text-rose-500 dark:text-rose-400">{errorMessage}</p>
      )}
    </div>
  );
}
