"use client";

import { useEffect, useState } from "react";
import { CheckCircleIcon, SparkleIcon } from "@/components/ui/icons";

const DONE_VISIBLE_MS = 2500; // "체크 완료" 요약을 보여주는 시간
const FADE_MS = 300; // 사라질 때 페이드아웃 길이(아래 transition-opacity duration와 맞춤)

const FATIGUE_SCALE = [
  { score: 1, emoji: "😄", label: "쌩쌩해요" },
  { score: 2, emoji: "🙂", label: "괜찮아요" },
  { score: 3, emoji: "😐", label: "보통이에요" },
  { score: 4, emoji: "😮‍💨", label: "지쳤어요" },
  { score: 5, emoji: "🥱", label: "많이 지쳤어요" },
];

function labelFor(score: number): string {
  return FATIGUE_SCALE.find((item) => item.score === score)?.label ?? "";
}

function emojiFor(score: number): string {
  return FATIGUE_SCALE.find((item) => item.score === score)?.emoji ?? "";
}

export function FatigueCheckinCard({
  initialScore = null,
  onSubmit,
}: {
  // 오늘 이미 체크인했으면(홈 화면을 나갔다 다시 들어온 경우 등) "완료" 요약을 또 보여줄 필요는
  // 없다는 피드백 — 그 기분을 "선택하는 순간"에만 한 번 잠깐 보여주면 충분하다. 그래서
  // initialScore가 있으면(= 서버에 이미 오늘 기록이 있으면) 아예 아무것도 안 그리고,
  // 이번 방문에서 직접 골랐을 때만(justSubmitted) 잠깐 보여줬다가 사라지게 한다.
  initialScore?: number | null;
  onSubmit: (score: number) => Promise<void>;
}) {
  const [selectedScore, setSelectedScore] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  // "완료" 요약으로 전환되는 순간 바로 뿅 바뀌지 않고 살짝 페이드되도록, 마운트 한 틱 뒤에
  // 투명도를 올린다(라이브러리 없이 CSS 트랜지션만으로 "전환 모션"을 만드는 가장 가벼운 방법).
  const [isDoneVisible, setIsDoneVisible] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  // "오늘 이미 체크인했다"는 state로 한 번 옮겨 담아두지 않고(useEffect로 동기화하지 않고)
  // 매 렌더마다 prop에서 직접 계산한다 — Next.js 라우터가 탭을 오갈 때 이 컴포넌트를 완전히
  // 새로 마운트하는 대신 재사용하는 경우가 있어서(다른 탭에 있는 동안 홈 화면이 백그라운드에서
  // 다시 그려짐), state로 한 번 복사해두면 그 이후 initialScore가 바뀌어도 안 바뀐 채 남는
  // 버그가 있었다. 방금 직접 고른 경우(justSubmitted)에는 이 조건과 무관하게 애니메이션을
  // 끝까지 보여준다.
  const alreadyDoneFromServer = initialScore !== null && !justSubmitted;

  useEffect(() => {
    if (!justSubmitted) return;
    const fadeInTimer = setTimeout(() => setIsDoneVisible(true), 20);
    const fadeOutTimer = setTimeout(() => setIsDoneVisible(false), DONE_VISIBLE_MS);
    const dismissTimer = setTimeout(() => setIsDismissed(true), DONE_VISIBLE_MS + FADE_MS);
    return () => {
      clearTimeout(fadeInTimer);
      clearTimeout(fadeOutTimer);
      clearTimeout(dismissTimer);
    };
  }, [justSubmitted]);

  async function handleSelect(score: number) {
    if (isSaving) return;
    setSelectedScore(score);
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await onSubmit(score);
      setIsDone(true);
      setJustSubmitted(true);
    } catch (error) {
      setSelectedScore(null);
      setErrorMessage(
        error instanceof Error ? error.message : "체크인을 저장하지 못했어요."
      );
    } finally {
      setIsSaving(false);
    }
  }

  if (isDismissed || alreadyDoneFromServer) return null;

  if (isDone && selectedScore !== null) {
    return (
      <div
        className={`flex items-center gap-3 rounded-xl border border-sky-100 dark:border-sky-500/20 bg-sky-50 dark:bg-sky-500/10 p-4 transition-opacity duration-300 ${
          isDoneVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <span className="text-2xl">{emojiFor(selectedScore)}</span>
        <div className="flex-1">
          <p className="flex items-center gap-1 text-sm font-semibold text-sky-600 dark:text-sky-400">
            <CheckCircleIcon className="h-4 w-4 shrink-0" />
            오늘 컨디션 체크 완료
          </p>
          <p className="mt-0.5 text-xs text-sky-500/80 dark:text-sky-400/80">
            {labelFor(selectedScore)}로 기록했어요
          </p>
        </div>
      </div>
    );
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
                ? "flex flex-1 flex-col items-center gap-1 rounded-xl bg-sky-500 py-2.5 text-white transition-colors"
                : "flex flex-1 flex-col items-center gap-1 rounded-xl bg-white dark:bg-slate-900 py-2.5 transition-colors"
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
