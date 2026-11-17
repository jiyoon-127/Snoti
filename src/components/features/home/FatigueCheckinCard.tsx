"use client";

import { useRef, useState } from "react";
import { CheckCircleIcon } from "@/components/ui/icons";

const FATIGUE_SCALE = [
  { score: 1, emoji: "😄", label: "쌩쌩해요" },
  { score: 2, emoji: "🙂", label: "괜찮아요" },
  { score: 3, emoji: "😐", label: "보통이에요" },
  { score: 4, emoji: "😮‍💨", label: "지쳤어요" },
  { score: 5, emoji: "🥱", label: "많이 지쳤어요" },
];

export function FatigueCheckinCard({ initialScore = null, onSubmit }: {
  initialScore?: number | null;
  onSubmit: (score: number) => Promise<void>;
}) {
  const [savedScore, setSavedScore] = useState<number | null>(null);
  const [selectedScore, setSelectedScore] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const doneScore = savedScore ?? initialScore;
  const done = FATIGUE_SCALE.find(({ score }) => score === doneScore);

  async function handleSelect(score: number) {
    if (saving.current) return;
    saving.current = true;
    setSelectedScore(score);
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await onSubmit(score);
      setSavedScore(score);
    } catch (error) {
      setSelectedScore(null);
      setErrorMessage(error instanceof Error ? error.message : "체크인을 저장하지 못했어요.");
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="mr-16 flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-slate-50 px-3 py-2 text-xs sm:mr-0 dark:bg-slate-900">
        <CheckCircleIcon className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <span className="font-semibold text-slate-700 dark:text-slate-200">오늘 컨디션 체크 완료</span>
        <span className="text-slate-500 dark:text-slate-400">{done.emoji} {done.label}</span>
      </div>
    );
  }

  // 모바일에서는 오른쪽 고정 FAB가 다섯 번째 응답을 가리지 않도록 버튼 영역을 비워둔다.
  return (
    <section aria-label="오늘의 컨디션" aria-busy={isSaving} className="mr-16 rounded-xl bg-slate-50 px-3 py-2 sm:mr-0 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">오늘 컨디션 어때요?</p>
        <div className="flex flex-1 items-center justify-between gap-1 sm:flex-none" role="group" aria-label="컨디션 선택">
          {FATIGUE_SCALE.map(({ score, emoji, label }) => (
            <button key={score} type="button" disabled={isSaving} onClick={() => handleSelect(score)} aria-label={label} aria-pressed={selectedScore === score} title={label}
              className={`flex min-h-11 min-w-11 flex-1 items-center justify-center rounded-lg text-xl transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 disabled:opacity-50 ${selectedScore === score ? "bg-sky-100 dark:bg-sky-500/20" : "hover:bg-white dark:hover:bg-slate-800"}`}>
              <span aria-hidden="true">{emoji}</span>
            </button>
          ))}
        </div>
      </div>
      {isSaving && <p role="status" className="mt-1 text-xs text-slate-500 dark:text-slate-400">저장 중...</p>}
      {errorMessage && <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errorMessage}</p>}
    </section>
  );
}
