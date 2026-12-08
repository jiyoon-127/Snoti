"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { StatTile } from "@/components/features/schedule/StatTile";
import { AlertCircleIcon, ChevronLeftIcon } from "@/components/ui/icons";
import { formatMMSS, formatMinutesEnglish, formatMinutesKorean } from "@/lib/duration";
import { createClient } from "@/lib/supabase/client";
import { markFocusStartAlertActed } from "@/lib/supabase/notificationPreferences";
import {
  completeScheduleBlock,
  markScheduleBlockIncomplete,
  MIN_RECORDED_STUDY_MINUTES,
  TOO_SHORT_MESSAGE,
} from "@/lib/supabase/scheduleBlocks";
import { loadStreakInfo } from "@/lib/supabase/streak";

// `/focus` — 집중 모드 (ui_designs/12_focus.png, 31_overtime.png)
// title/block/minutes 쿼리 파라미터로 다른 화면(예: 시험 단계별 학습)에서 특정 과제를 넘겨줄 수 있다.
// blockId가 있으면(홈 화면의 study 블록에서 들어온 경우) 완료/미완료 시 실제 schedule_blocks에 저장한다.
const DEFAULT_TASK_TITLE = "집중 시간";
const DEFAULT_ESTIMATED_MINUTES = 60;
const EXTEND_MINUTES = 15;
const COMPLETE_ROUTE = "/focus/complete";
const INCOMPLETE_ROUTE = "/focus/incomplete";
const LOG_ROUTE = "/focus/log";
const HOME_ROUTE = "/home";
// 다른 앱/탭으로 못 가게 막는 건 웹앱 특성상 불가능해서(OS 권한이 필요한 영역), 대신 "자리를
// 비웠다가 돌아온 것"만 감지해서 눈치를 준다 — 강제가 아니라 자각시키는 용도. 아주 잠깐
// 화면이 가려지는 것(예: 알림 당겨보기)까지 매번 걸리면 짜증나니 최소 시간 이상 비운 경우만 본다.
const AWAY_THRESHOLD_SECONDS = 3;
const AWAY_MESSAGE_DURATION_MS = 4000;
const AWAY_MESSAGES = [
  "다른 데 다녀오신 거 다 봤어요!",
  "잠깐 눈 돌리셨네요~ 다시 가볼까요?",
  "어디 다녀오셨어요? 티 나요~",
  "딴 데 보고 오신 거 알아요. 다시 집중해볼까요?",
  "자리 비우신 거 확인했어요. 이어서 가봐요~",
  "잠깐 한눈파셨죠? 다시 돌아와요!",
  "다녀오셨네요. 남은 시간 마저 채워볼까요?",
  "딴짓 좀 하셨죠? 그래도 다시 시작해봐요!",
];

export default function FocusPage({
  searchParams,
}: {
  searchParams: Promise<{
    title?: string;
    block?: string;
    minutes?: string;
    blockId?: string;
    mode?: string;
    from?: string;
  }>;
}) {
  const router = useRouter();
  const params = use(searchParams);
  const taskTitle = params.title || DEFAULT_TASK_TITLE;
  const blockId = params.blockId;
  const initialEstimatedMinutes =
    Number(params.minutes) > 0 ? Number(params.minutes) : DEFAULT_ESTIMATED_MINUTES;
  // 일정에 묶인 집중(기존)이 아니라, 계획에 없던 "그냥 집중하기" — 목표 시간 없이 스톱워치로
  // 잰 다음, 완료하고 나서 /focus/log에서 과목·과제를 고르게 한다.
  const isStopwatch = params.mode === "stopwatch";
  const isFromAlert = params.from === "alert";

  // 이 공부에 집중 시작 알림을 보냈었다면 "반응함"으로 기록한다 — 5번 연속 반응이 없으면 그 알림을
  // 자동으로 끄는데(focus-start 크론), 알림을 안 누르고 앱에서 직접 들어와도 반응한 것으로 친다.
  useEffect(() => {
    if (!blockId) return;
    markFocusStartAlertActed(createClient(), blockId, isFromAlert).catch(() => {});
  }, [blockId, isFromAlert]);

  const [isPaused, setIsPaused] = useState(false);
  const [estimatedMinutes, setEstimatedMinutes] = useState(initialEstimatedMinutes);
  // remainingSeconds/overtimeSeconds를 하나로 묶어서 같이 갱신한다 — 아래 advanceTimer가 "남은
  // 시간을 다 쓰고 넘친 만큼"을 한 번에 계산해야 하는데, 따로따로면 갱신 함수 안에서 서로의
  // 최신값을 바로 못 읽어서 계산이 어긋난다.
  const [timer, setTimer] = useState({
    remainingSeconds: initialEstimatedMinutes * 60,
    overtimeSeconds: 0,
  });
  // 스톱워치 모드 전용 — 목표 없이 그냥 흐른 시간만 센다.
  const [stopwatchSeconds, setStopwatchSeconds] = useState(0);
  const [doNotDisturb, setDoNotDisturb] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [awayMessage, setAwayMessage] = useState<string | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  // 마지막으로 시간을 계산했던 실제 시각 — setInterval의 "1초마다 1씩 깎기"는 창을 오래
  // 최소화해두면(브라우저가 백그라운드 탭의 타이머를 늦추거나 아예 멈춰서) 실제로 지난 시간과
  // 어긋난다. 그 대신 매번 "진짜 몇 초가 지났는지"를 시계로 계산해서 따라잡는다.
  // 0으로만 시작해두고(렌더 중에는 Date.now()를 부르면 안 돼서), 실제 시각은 아래 interval
  // 이펙트가 마운트되자마자 채워준다 — advanceTimer는 그 이후에만 호출된다.
  const lastTickAtRef = useRef<number>(0);

  // remainingSeconds가 0이 되는 순간 자연스럽게 시간 초과 상태가 된다 (별도 상태로 동기화하지 않음)
  const phase: "active" | "overtime" = timer.remainingSeconds > 0 ? "active" : "overtime";

  const advanceTimer = useCallback(() => {
    const now = Date.now();
    const elapsedSeconds = Math.max(0, Math.round((now - lastTickAtRef.current) / 1000));
    lastTickAtRef.current = now;
    if (elapsedSeconds <= 0) return;
    if (isStopwatch) {
      setStopwatchSeconds((seconds) => seconds + elapsedSeconds);
      return;
    }
    setTimer((prev) => {
      if (elapsedSeconds <= prev.remainingSeconds) {
        return { remainingSeconds: prev.remainingSeconds - elapsedSeconds, overtimeSeconds: prev.overtimeSeconds };
      }
      return {
        remainingSeconds: 0,
        overtimeSeconds: prev.overtimeSeconds + (elapsedSeconds - prev.remainingSeconds),
      };
    });
  }, [isStopwatch]);

  useEffect(() => {
    if (isPaused) return;
    lastTickAtRef.current = Date.now();
    const id = setInterval(advanceTimer, 1000);
    return () => clearInterval(id);
  }, [isPaused, advanceTimer]);

  // 다른 앱/탭으로 갔다가 돌아오면(화면이 숨겨졌다 다시 보이면) 눈치 문구를 하나 랜덤으로 띄우고,
  // 다음 1초 틱을 기다리지 않고 바로 시간을 따라잡는다 — 안 그러면 돌아온 직후 잠깐 화면이
  // 멈춰 보인다.
  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState !== "visible") return;

      if (hiddenAtRef.current !== null) {
        const awaySeconds = (Date.now() - hiddenAtRef.current) / 1000;
        hiddenAtRef.current = null;
        if (awaySeconds >= AWAY_THRESHOLD_SECONDS) {
          setAwayMessage(AWAY_MESSAGES[Math.floor(Math.random() * AWAY_MESSAGES.length)]);
        }
      }
      if (!isPaused) advanceTimer();
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [isPaused, advanceTimer]);

  useEffect(() => {
    if (!awayMessage) return;
    const timeout = setTimeout(() => setAwayMessage(null), AWAY_MESSAGE_DURATION_MS);
    return () => clearTimeout(timeout);
  }, [awayMessage]);

  async function handleComplete() {
    if (isStopwatch) {
      // 예전엔 Math.max(1, …)로 몇 초만 해도 1분으로 저장됐다 — 일정 집중과 같이 1분 미만은 기록하지 않는다.
      const elapsedMinutes = Math.round(stopwatchSeconds / 60);
      if (elapsedMinutes < MIN_RECORDED_STUDY_MINUTES) {
        setSaveError(TOO_SHORT_MESSAGE);
        return;
      }
      router.push(`${LOG_ROUTE}?${new URLSearchParams({ minutes: String(elapsedMinutes) }).toString()}`);
      return;
    }

    const elapsedMinutes = Math.round(
      (estimatedMinutes * 60 - timer.remainingSeconds) / 60
    );

    if (!blockId) {
      const query = new URLSearchParams({
        title: taskTitle,
        estimated: String(estimatedMinutes),
        actual: String(elapsedMinutes),
      });
      router.push(`${COMPLETE_ROUTE}?${query.toString()}`);
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      // 완료 처리 "전" 스트릭을 먼저 구해서 넘겨줘야, 완료 화면에서 "전 -> 후" 변화를 보여줄 수 있다.
      const before = await loadStreakInfo(supabase);
      await completeScheduleBlock(supabase, blockId, elapsedMinutes);

      const query = new URLSearchParams({
        title: taskTitle,
        estimated: String(estimatedMinutes),
        actual: String(elapsedMinutes),
        streakBefore: String(before.currentStreakDays),
        blockId,
      });
      router.push(`${COMPLETE_ROUTE}?${query.toString()}`);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "저장 중 오류가 발생했어요."
      );
      setIsSaving(false);
    }
  }

  async function handleMarkIncomplete() {
    if (!blockId) {
      const query = new URLSearchParams({
        title: taskTitle,
        estimated: String(estimatedMinutes),
        actual: String(totalElapsedMinutes),
      });
      router.push(`${INCOMPLETE_ROUTE}?${query.toString()}`);
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await markScheduleBlockIncomplete(supabase, blockId, totalElapsedMinutes);

      const query = new URLSearchParams({
        blockId,
        title: taskTitle,
        estimated: String(estimatedMinutes),
        actual: String(totalElapsedMinutes),
      });
      router.push(`${INCOMPLETE_ROUTE}?${query.toString()}`);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "저장 중 오류가 발생했어요."
      );
      setIsSaving(false);
    }
  }

  function handleExtend() {
    setEstimatedMinutes((minutes) => minutes + EXTEND_MINUTES);
    lastTickAtRef.current = Date.now();
    setTimer({ remainingSeconds: EXTEND_MINUTES * 60, overtimeSeconds: 0 });
    setIsPaused(false);
  }

  const overtimeMinutes = Math.floor(timer.overtimeSeconds / 60);
  const totalElapsedMinutes = estimatedMinutes + overtimeMinutes;
  const ringPercent =
    phase === "active"
      ? (timer.remainingSeconds / (estimatedMinutes * 60)) * 100
      : 100;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-4 pt-6">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => router.push(HOME_ROUTE)}
            aria-label="뒤로"
            className="mt-1 text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">집중 모드</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{taskTitle}</p>
          </div>
        </div>
        <span
          className={
            !isStopwatch && phase === "overtime"
              ? "shrink-0 rounded-full bg-rose-100 dark:bg-rose-500/15 px-3 py-1 text-xs font-bold text-rose-600 dark:text-rose-400"
              : "shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400"
          }
        >
          {isStopwatch ? "집중 중" : phase === "overtime" ? "시간 초과" : "스트릭 유지 중"}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-8">
        {awayMessage && (
          <div className="mb-4 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-3 text-center text-sm font-semibold text-slate-600 dark:text-slate-300">
            {awayMessage}
          </div>
        )}

        <div className="flex justify-center">
          <ProgressRing
            percent={isStopwatch ? 100 : ringPercent}
            color={
              !isStopwatch && phase === "overtime"
                ? "var(--color-rose-400, #fb7185)"
                : "var(--color-sky-400, #38bdf8)"
            }
          >
            {isStopwatch ? (
              <div className="text-center">
                <p className="text-4xl font-bold text-slate-900 dark:text-slate-50">
                  {formatMMSS(stopwatchSeconds)}
                </p>
                <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">지금까지 집중한 시간</p>
              </div>
            ) : phase === "active" ? (
              <div className="text-center">
                <p className="text-4xl font-bold text-slate-900 dark:text-slate-50">
                  {formatMMSS(timer.remainingSeconds)}
                </p>
                <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">남은 집중 시간</p>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-4xl font-bold text-rose-600 dark:text-rose-400">
                  {formatMinutesEnglish(totalElapsedMinutes)}
                </p>
                <p className="mt-1 text-sm text-rose-400">
                  +{overtimeMinutes}분 초과
                </p>
              </div>
            )}
          </ProgressRing>
        </div>

        {isStopwatch ? (
          <div className="mt-8 flex flex-col gap-4">
            <div>
              <p className="text-base font-bold text-slate-900 dark:text-slate-50">{taskTitle}</p>
              <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">
                완료하면 과목을 고를 수 있어요
              </p>
            </div>
          </div>
        ) : phase === "active" ? (
          <div className="mt-8 flex flex-col gap-4">
            <div>
              <p className="text-base font-bold text-slate-900 dark:text-slate-50">{taskTitle}</p>
              <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">
                예상 시간 {formatMinutesKorean(estimatedMinutes)}으로 계산했어요
              </p>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-slate-800 p-4">
              <div>
                <p className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  방해금지 모드
                </p>
                <p className="text-sm text-slate-400 dark:text-slate-500">허용: LMS · 계산기</p>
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
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
              <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              예상 시간이 끝났지만 진행 중이에요. 어떻게 마무리할까요?
            </div>
          </div>
        )}

        {saveError && (
          <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-4 pb-8 pt-4">
        {isStopwatch || phase === "active" ? (
          <>
            <button
              type="button"
              onClick={() => setIsPaused((paused) => !paused)}
              disabled={isSaving}
              className="rounded-xl bg-slate-800 dark:bg-slate-700 px-6 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              {isPaused ? "재개" : "일시정지"}
            </button>
            <button
              type="button"
              onClick={handleComplete}
              disabled={isSaving}
              className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              {isSaving ? "저장 중..." : "완료하기"}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handleExtend}
              disabled={isSaving}
              className="rounded-xl bg-slate-800 dark:bg-slate-700 px-6 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              15분 더
            </button>
            <button
              type="button"
              onClick={handleMarkIncomplete}
              disabled={isSaving}
              className="flex-1 rounded-xl bg-amber-500 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              {isSaving ? "저장 중..." : "미완료로 종료"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
