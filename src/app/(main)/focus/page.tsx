"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { StatTile } from "@/components/features/schedule/StatTile";
import { AlertCircleIcon } from "@/components/ui/icons";
import { formatMMSS, formatMinutesEnglish, formatMinutesKorean } from "@/lib/duration";

// `/focus` — 집중 모드 (ui_designs/12_focus.png, 31_overtime.png)
const BLOCK_LABEL = "자료구조 과제 · 1차 블록";
const TASK_TITLE = "자료구조 1-35쪽";
const INITIAL_ESTIMATED_MINUTES = 60;
const EXTEND_MINUTES = 15;
const COMPLETE_ROUTE = "/focus/complete";
const HOME_ROUTE = "/home";

export default function FocusPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<"active" | "overtime">("active");
  const [isPaused, setIsPaused] = useState(false);
  const [estimatedMinutes, setEstimatedMinutes] = useState(INITIAL_ESTIMATED_MINUTES);
  const [remainingSeconds, setRemainingSeconds] = useState(INITIAL_ESTIMATED_MINUTES * 60);
  const [overtimeSeconds, setOvertimeSeconds] = useState(0);
  const [doNotDisturb, setDoNotDisturb] = useState(true);

  useEffect(() => {
    if (phase === "active" && isPaused) return;
    const id = setInterval(() => {
      if (phase === "active") {
        setRemainingSeconds((seconds) => (seconds <= 1 ? 0 : seconds - 1));
      } else {
        setOvertimeSeconds((seconds) => seconds + 1);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [phase, isPaused]);

  useEffect(() => {
    if (phase === "active" && remainingSeconds === 0) {
      setPhase("overtime");
    }
  }, [phase, remainingSeconds]);

  function handleComplete() {
    const elapsedMinutes = Math.round(
      (estimatedMinutes * 60 - remainingSeconds) / 60
    );
    router.push(
      `${COMPLETE_ROUTE}?estimated=${estimatedMinutes}&actual=${elapsedMinutes}`
    );
  }

  function handleExtend() {
    setEstimatedMinutes((minutes) => minutes + EXTEND_MINUTES);
    setRemainingSeconds(EXTEND_MINUTES * 60);
    setOvertimeSeconds(0);
    setIsPaused(false);
    setPhase("active");
  }

  const overtimeMinutes = Math.floor(overtimeSeconds / 60);
  const totalElapsedMinutes = estimatedMinutes + overtimeMinutes;
  const ringPercent =
    phase === "active"
      ? (remainingSeconds / (estimatedMinutes * 60)) * 100
      : 100;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-6 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">집중 모드</h1>
          <p className="mt-1 text-sm text-slate-500">{BLOCK_LABEL}</p>
        </div>
        <span
          className={
            phase === "overtime"
              ? "shrink-0 rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-600"
              : "shrink-0 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-600"
          }
        >
          {phase === "overtime" ? "시간 초과" : "스트릭 유지 중"}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-8">
        <div className="flex justify-center">
          <ProgressRing
            percent={ringPercent}
            color={
              phase === "overtime"
                ? "var(--color-rose-400, #fb7185)"
                : "var(--color-sky-400, #38bdf8)"
            }
          >
            {phase === "active" ? (
              <div className="text-center">
                <p className="text-4xl font-bold text-slate-900">
                  {formatMMSS(remainingSeconds)}
                </p>
                <p className="mt-1 text-sm text-slate-400">남은 집중 시간</p>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-4xl font-bold text-rose-600">
                  {formatMinutesEnglish(totalElapsedMinutes)}
                </p>
                <p className="mt-1 text-sm text-rose-400">
                  +{overtimeMinutes}분 초과
                </p>
              </div>
            )}
          </ProgressRing>
        </div>

        {phase === "active" ? (
          <div className="mt-8 flex flex-col gap-4">
            <div>
              <p className="text-lg font-bold text-slate-900">{TASK_TITLE}</p>
              <p className="mt-1 text-sm text-slate-400">
                AI가 {formatMinutesKorean(estimatedMinutes)}을 추천했어요
              </p>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-slate-100 p-4">
              <div>
                <p className="text-base font-semibold text-slate-900">
                  방해금지 모드
                </p>
                <p className="text-sm text-slate-400">허용: LMS · 계산기</p>
              </div>
              <ToggleSwitch
                checked={doNotDisturb}
                onChange={setDoNotDisturb}
                label="방해금지 모드"
              />
            </div>
          </div>
        ) : (
          <div className="mt-8 flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-2">
              <StatTile label="예상" value={formatMinutesEnglish(estimatedMinutes)} />
              <StatTile label="실제" value={formatMinutesEnglish(totalElapsedMinutes)} />
              <StatTile label="상태" value="미완료" />
            </div>
            <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-700">
              <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              예상 시간이 끝났지만 진행 중이에요. 어떻게 마무리할까요?
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-6 pb-8 pt-4">
        {phase === "active" ? (
          <>
            <button
              type="button"
              onClick={() => setIsPaused((paused) => !paused)}
              className="rounded-2xl bg-slate-800 px-6 py-4 text-base font-bold text-white"
            >
              {isPaused ? "재개" : "일시정지"}
            </button>
            <button
              type="button"
              onClick={handleComplete}
              className="flex-1 rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
            >
              완료하기
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handleExtend}
              className="rounded-2xl bg-slate-800 px-6 py-4 text-base font-bold text-white"
            >
              15분 더
            </button>
            <button
              type="button"
              onClick={() => router.push(HOME_ROUTE)}
              className="flex-1 rounded-2xl bg-amber-500 py-4 text-base font-bold text-white"
            >
              미완료로 종료
            </button>
          </>
        )}
      </div>
    </div>
  );
}
