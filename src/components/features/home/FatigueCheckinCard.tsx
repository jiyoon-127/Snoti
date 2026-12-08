"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircleIcon } from "@/components/ui/icons";

const DONE_VISIBLE_MS = 2000; // "체크 완료"를 보여주고 카드를 치우기까지의 시간

// 이모지는 기기마다 모양이 다르고 "AI 같다"는 의견이 있어서, 앱 색(하늘색) 배터리 칸으로 컨디션을 보여준다.
// 점수는 그대로(1 = 쌩쌩 … 5 = 많이 지침), 배터리 칸은 6 - 점수.
const FATIGUE_SCALE = [
  { score: 1, short: "쌩쌩", label: "쌩쌩해요" },
  { score: 2, short: "괜찮음", label: "괜찮아요" },
  { score: 3, short: "보통", label: "보통이에요" },
  { score: 4, short: "지침", label: "지쳤어요" },
  { score: 5, short: "많이 지침", label: "많이 지쳤어요" },
];

function BatteryIcon({ bars, className }: { bars: number; className?: string }) {
  return (
    <svg viewBox="0 0 30 16" className={className} aria-hidden="true">
      <rect x="1" y="1" width="25" height="14" rx="3" fill="none" strokeWidth="1.5" className="stroke-slate-300 dark:stroke-slate-600" />
      <rect x="27" y="5" width="2" height="6" rx="1" className="fill-slate-300 dark:fill-slate-600" />
      {Array.from({ length: 5 }, (_, i) => (
        <rect
          key={i}
          x={3.5 + i * 4.4}
          y="3.5"
          width="3.4"
          height="9"
          rx="1"
          className={i < bars ? "fill-sky-500 dark:fill-sky-400" : "fill-transparent"}
        />
      ))}
    </svg>
  );
}

export function FatigueCheckinCard({ initialScore = null, onSubmit }: {
  initialScore?: number | null;
  onSubmit: (score: number) => Promise<void>;
}) {
  const [savedScore, setSavedScore] = useState<number | null>(null);
  const [selectedScore, setSelectedScore] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // 방금 고른 경우에만 "체크 완료"를 보여주고, 이미 체크한 날 다시 들어오면 카드를 안 그린다 —
  // 오늘 일정 바로 위에 있어서, 완료 줄이 계속 남으면 글자만 늘어난다.
  const done = FATIGUE_SCALE.find(({ score }) => score === savedScore);
  // 방금 체크했으면 "체크 완료"를 잠깐 보여준 뒤 카드를 치운다.
  const [isHidden, setIsHidden] = useState(false);
  useEffect(() => {
    if (savedScore === null) return;
    const timer = setTimeout(() => setIsHidden(true), DONE_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [savedScore]);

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

  if (isHidden || (!done && initialScore !== null)) return null;

  if (done) {
    return (
      <div role="status" className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-900">
        <CheckCircleIcon className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <span className="font-semibold text-slate-700 dark:text-slate-200">오늘 컨디션 체크 완료</span>
        <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
          <BatteryIcon bars={6 - done.score} className="h-3 w-6" />
          {done.label}
        </span>
      </div>
    );
  }

  return (
    <section aria-label="오늘의 컨디션" aria-busy={isSaving} className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">오늘 컨디션 어때요?</p>
        <div className="flex flex-1 items-center justify-between gap-1 sm:flex-none" role="group" aria-label="컨디션 선택">
          {FATIGUE_SCALE.map(({ score, short, label }) => (
            <button key={score} type="button" disabled={isSaving} onClick={() => handleSelect(score)} aria-label={label} aria-pressed={selectedScore === score} title={label}
              className={`flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 disabled:opacity-50 ${selectedScore === score ? "bg-sky-100 dark:bg-sky-500/20" : "hover:bg-white dark:hover:bg-slate-800"}`}>
              <BatteryIcon bars={6 - score} className="h-4 w-8" />
              <span aria-hidden="true" className="whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">{short}</span>
            </button>
          ))}
        </div>
      </div>
      {isSaving && <p role="status" className="mt-1 text-xs text-slate-500 dark:text-slate-400">저장 중...</p>}
      {errorMessage && <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errorMessage}</p>}
    </section>
  );
}
