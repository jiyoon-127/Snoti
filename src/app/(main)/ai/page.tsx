"use client";

import { useShowPlacementReasons } from "@/hooks/useShowPlacementReasons";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MethodTabs, type QuickAddMethod } from "@/components/features/quickadd/MethodTabs";
import { VoiceInputPanel } from "@/components/features/quickadd/VoiceInputPanel";
import { PhotoInputPanel } from "@/components/features/quickadd/PhotoInputPanel";
import { ManualInputPanel } from "@/components/features/quickadd/ManualInputPanel";
import { ParsedFieldsCard } from "@/components/features/quickadd/ParsedFieldsCard";
import { DurationChips, DURATION_MINUTES, type DurationValue } from "@/components/features/quickadd/DurationChips";
import { SplitTimelineCard } from "@/components/features/quickadd/SplitTimelineCard";
import { toParsedRequest, toQuickTaskSummary } from "@/components/features/quickadd/toParsedRequest";
import type { ParsedRequest } from "@/components/features/quickadd/types";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";
import { createClient } from "@/lib/supabase/client";
import {
  previewQuickTaskPlacement,
  confirmQuickTask,
  confirmAppointment,
  type QuickTaskDraft,
} from "@/lib/supabase/quickTasks";
import { confirmQuickTaskManual } from "@/lib/supabase/manualPlacement";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { WeekSlotPicker } from "@/components/features/schedule/WeekSlotPicker";
import { XIcon, ChevronLeftIcon } from "@/components/ui/icons";
import { formatMinutesKorean } from "@/lib/duration";
import { buildCurrentWeek, toTimeRangeLabel, weekdayLabel, addMinutesToIso } from "@/lib/scheduling/format";

// `/ai` — 빠른 입력 (ui_designs/10_voice_input.png, 11_split.png)
const HOME_ROUTE = "/home";

const DEFAULT_DURATION: Exclude<DurationValue, "custom"> = 2;

type CapturedTask = {
  task: AnalyzedQuickTask;
  source: "voice" | "photo" | "manual";
  transcript?: string;
};

export default function QuickAddPage() {
  const router = useRouter();
  // 파일럿 A/B 실험(명세서 #25) — 숨김 그룹에는 배치 이유를 보여주지 않는다.
  const showReasons = useShowPlacementReasons();
  const [phase, setPhase] = useState<"capture" | "result" | "manual-place">("capture");
  const [activeMethod, setActiveMethod] = useState<QuickAddMethod>("voice");
  const [captured, setCaptured] = useState<CapturedTask | null>(null);
  // 음성/사진 인식이 틀렸을 때(예: 과목명을 잘못 알아들음) 바로 고칠 수 있게 하는 수정 모드.
  const [isEditing, setIsEditing] = useState(false);
  const [duration, setDuration] = useState<DurationValue>(DEFAULT_DURATION);
  const [parsedRequest, setParsedRequest] = useState<ParsedRequest | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // "직접 시간 고르기" — AI 자동 배치 대신 주간 시간표에서 사용자가 직접 빈 칸을 탭해서 고르는 흐름.
  const [weekOffset, setWeekOffset] = useState(0);
  const [weekBlocks, setWeekBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [weekLoadError, setWeekLoadError] = useState<string | null>(null);
  const [manualStartsAt, setManualStartsAt] = useState<string | null>(null);

  function handleChangeMethod(method: QuickAddMethod) {
    setActiveMethod(method);
    setCaptured(null);
    setParsedRequest(null);
    setPlaceError(null);
    setIsEditing(false);
  }

  function handleCaptured(
    task: AnalyzedQuickTask,
    meta: { source: "voice" | "photo" | "manual"; transcript?: string }
  ) {
    setCaptured({ task, source: meta.source, transcript: meta.transcript });
    // 예상 소요시간이 이미 있으면(직접 입력, 또는 음성/사진에서 언급된 경우) 그 값을 그대로 쓰고
    // 물어보지 않는다. 없을 때만(예: 음성에서 소요시간을 말하지 않은 경우) 아래 follow-up 칩으로 묻는다.
    setDuration(DEFAULT_DURATION);
    setPlaceError(null);
    setIsEditing(false);
  }

  // "수정" 폼(ManualInputPanel)에서 다시 제출됐을 때 — 원래 인식 출처(voice/photo)는 그대로 두고
  // (위에 "인식 완료" 문구·원문은 계속 보여주려고) 값만 바꿔치기한다.
  function handleEditSubmit(task: AnalyzedQuickTask) {
    setCaptured((current) => (current ? { ...current, task } : { task, source: "manual" }));
    setDuration(DEFAULT_DURATION);
    setPlaceError(null);
    setIsEditing(false);
  }

  // 예상 소요시간이 이미 채워져 있으면(직접 입력 폼, 또는 AI가 음성/사진에서 추출) 그 정확한 값을 쓰고,
  // 비어 있을 때만 follow-up 칩(duration state)으로 고른 값을 쓴다.
  function currentMinutes(): number {
    if (captured?.task.estimatedMinutes != null) return captured.task.estimatedMinutes;
    if (duration === "custom") return DURATION_MINUTES[DEFAULT_DURATION];
    return DURATION_MINUTES[duration];
  }

  function buildDraft(): QuickTaskDraft | null {
    if (!captured) return null;
    return {
      title: captured.task.title,
      category: captured.task.category,
      courseId: captured.task.courseId,
      dueAt: captured.task.dueAt,
      estimatedMinutes: currentMinutes(),
      prefersSplit: captured.task.prefersSplit,
      skipPlacement: captured.task.skipPlacement ?? false,
      source: captured.source,
      rawInput: captured.transcript ?? null,
    };
  }

  // "배치 안 함"을 고른 과제 — 자동 배치 미리보기 없이 바로 등록만 한다(confirmQuickTask가
  // draft.skipPlacement를 보고 공부 시간은 저장하지 않는다).
  async function handleConfirmNoPlacement() {
    const draft = buildDraft();
    if (!draft) return;

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmQuickTask(supabase, draft);
      router.push(HOME_ROUTE);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  async function runPlacementPreview() {
    const draft = buildDraft();
    if (!draft || !captured) return;

    setIsPlacing(true);
    setPlaceError(null);
    try {
      const supabase = createClient();
      const placement = await previewQuickTaskPlacement(supabase, draft);
      setParsedRequest(toParsedRequest(captured.task, placement, captured.transcript));
      setPhase("result");
    } catch (error) {
      setPlaceError(error instanceof Error ? error.message : "배치 계산 중 오류가 발생했어요.");
    } finally {
      setIsPlacing(false);
    }
  }

  async function handleConfirm() {
    const draft = buildDraft();
    if (!draft) return;

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmQuickTask(supabase, draft);
      router.push(HOME_ROUTE);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  // 약속인데 시각까지 정해진 경우(23:59는 "시각 모름" 기본값이라 제외) — 빈 시간을 찾을 필요 없이
  // 그 시각 그대로 바로 확정한다.
  const hasExactAppointmentTime =
    captured?.task.category === "appointment" &&
    !!captured.task.dueAt &&
    !captured.task.dueAt.includes("T23:59:00");

  async function handleConfirmAppointment() {
    const draft = buildDraft();
    if (!draft) return;

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmAppointment(supabase, draft);
      router.push(HOME_ROUTE);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  async function loadWeekBlocks(offset: number) {
    setWeekLoadError(null);
    try {
      const supabase = createClient();
      const days = buildCurrentWeek(offset);
      const result = await loadScheduleBlocks(supabase, {
        from: days[0].dateIso,
        to: days[days.length - 1].dateIso,
      });
      setWeekBlocks(result);
    } catch (error) {
      setWeekLoadError(error instanceof Error ? error.message : "일정을 불러오지 못했어요.");
    }
  }

  function openManualPlace() {
    setPhase("manual-place");
    setManualStartsAt(null);
    setWeekOffset(0);
    setWeekBlocks(null);
    loadWeekBlocks(0);
  }

  function changeWeek(delta: number) {
    const next = weekOffset + delta;
    setWeekOffset(next);
    setManualStartsAt(null);
    setWeekBlocks(null);
    loadWeekBlocks(next);
  }

  async function handleConfirmManual() {
    const draft = buildDraft();
    if (!draft || !manualStartsAt) return;

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmQuickTaskManual(supabase, draft, manualStartsAt);
      router.push(HOME_ROUTE);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  if (phase === "manual-place" && captured) {
    const days = buildCurrentWeek(weekOffset);
    const weekLabel =
      weekOffset === 0
        ? "이번 주"
        : `${days[0].dateIso.slice(5).replace("-", "/")} ~ ${days[days.length - 1].dateIso.slice(5).replace("-", "/")}`;

    return (
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-6">
          <button
            type="button"
            onClick={() => setPhase("capture")}
            aria-label="뒤로"
            className="text-slate-400 dark:text-slate-500"
          >
            <XIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">직접 시간 고르기</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {captured.task.title} · {formatMinutesKorean(currentMinutes())}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6">
          {weekLoadError && (
            <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {weekLoadError}
            </div>
          )}

          {weekBlocks === null ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
          ) : (
            <WeekSlotPicker
              weekDays={days}
              blocks={weekBlocks}
              durationMinutes={currentMinutes()}
              selectedStartsAt={manualStartsAt}
              onPick={setManualStartsAt}
              onPrevWeek={() => changeWeek(-1)}
              onNextWeek={() => changeWeek(1)}
              weekLabel={weekLabel}
            />
          )}

          {manualStartsAt && (
            <div className="mt-4 rounded-xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-sm text-sky-700 dark:text-sky-300">
              {weekdayLabel(manualStartsAt)}요일{" "}
              {toTimeRangeLabel(manualStartsAt, addMinutesToIso(manualStartsAt, currentMinutes()))}에 배치할게요
            </div>
          )}

          {saveError && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {saveError}
            </div>
          )}
        </div>

        <div className="px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={handleConfirmManual}
            disabled={!manualStartsAt || isSaving}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isSaving ? "저장 중..." : "이 시간으로 확정"}
          </button>
        </div>
      </div>
    );
  }

  if (phase === "result" && parsedRequest) {
    const durationLabel = formatMinutesKorean(currentMinutes());
    return (
      <div className="flex flex-1 flex-col">
        <div className="flex items-start gap-3 px-4 pt-6">
          <button
            type="button"
            onClick={() => setPhase("capture")}
            aria-label="뒤로"
            className="mt-1 text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">자동 배치 결과</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {parsedRequest.title} · {durationLabel} → {parsedRequest.sessions.length}회
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6">
          {parsedRequest.sessions.length > 0 ? (
            <SplitTimelineCard sessions={parsedRequest.sessions} />
          ) : (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
              아직 배치할 빈 시간을 찾지 못했어요.
            </div>
          )}

          {showReasons && (<>
          <p className="mt-6 text-sm font-semibold text-slate-500 dark:text-slate-400">배치 이유</p>
          <div className="mt-3 flex flex-col gap-3">
            {parsedRequest.reasons.map((reason) => (
              <div
                key={reason.tag}
                className="flex items-center gap-3 rounded-xl border border-slate-100 dark:border-slate-800 p-4"
              >
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${reason.toneClass}`}
                >
                  {reason.tag}
                </span>
                <span className="text-sm text-slate-700 dark:text-slate-200">{reason.description}</span>
              </div>
            ))}
          </div>
          </>)}

          {placeError && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {placeError}
            </div>
          )}
          {saveError && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {saveError}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={runPlacementPreview}
            disabled={isPlacing || isSaving}
            className="rounded-xl bg-slate-100 dark:bg-slate-800 px-6 py-4 text-base font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
          >
            {isPlacing ? "재배치 중..." : "다시 배치"}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isPlacing || isSaving}
            className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isSaving ? "저장 중..." : "이대로 확정"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          aria-label="닫기"
          className="text-slate-400 dark:text-slate-500"
        >
          <XIcon className="h-5 w-5" />
        </button>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">일정 추가</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        <MethodTabs value={activeMethod} onChange={handleChangeMethod} />

        <div className="mt-4 flex flex-col gap-4">
          {!captured && activeMethod === "voice" && (
            <VoiceInputPanel onCaptured={handleCaptured} />
          )}
          {!captured && activeMethod === "photo" && (
            <PhotoInputPanel onCaptured={handleCaptured} />
          )}
          {!captured && activeMethod === "manual" && (
            <ManualInputPanel onSubmit={handleCaptured} />
          )}

          {captured?.transcript && activeMethod === "voice" && (
            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-4">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                인식 완료
              </span>
              <p className="mt-3 text-base leading-7 text-slate-900 dark:text-slate-50">
                &quot;{captured.transcript}&quot;
              </p>
            </div>
          )}

          {captured && isEditing && (
            <ManualInputPanel initialTask={captured.task} onSubmit={handleEditSubmit} />
          )}

          {captured && !isEditing && (
            <>
              {captured.task.mockMode && (
                <span className="w-fit rounded-full bg-amber-100 dark:bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                  테스트 모드(목 데이터)
                </span>
              )}
              <ParsedFieldsCard
                request={toQuickTaskSummary(captured.task)}
                onEdit={() => setIsEditing(true)}
              />
              {captured.task.estimatedMinutes == null && (
                <DurationChips value={duration} onChange={setDuration} />
              )}

              {placeError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                  {placeError}
                </div>
              )}
              {saveError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                  {saveError}
                </div>
              )}

              {hasExactAppointmentTime ? (
                <button
                  type="button"
                  onClick={handleConfirmAppointment}
                  disabled={isSaving}
                  className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
                >
                  {isSaving ? "저장 중..." : "이 시간으로 약속 추가하기"}
                </button>
              ) : captured.task.skipPlacement ? (
                <button
                  type="button"
                  onClick={handleConfirmNoPlacement}
                  disabled={isSaving}
                  className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
                >
                  {isSaving ? "등록 중..." : "과제만 등록하기 (공부 시간은 나중에 직접)"}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={runPlacementPreview}
                    disabled={isPlacing}
                    className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
                  >
                    {isPlacing ? "배치 계산 중..." : "자동 배치 결과 보기 →"}
                  </button>
                  <button
                    type="button"
                    onClick={openManualPlace}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300"
                  >
                    내가 직접 시간 고르기
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
