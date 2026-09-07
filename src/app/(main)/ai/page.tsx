"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MethodTabs, type QuickAddMethod } from "@/components/features/quickadd/MethodTabs";
import { VoiceInputPanel } from "@/components/features/quickadd/VoiceInputPanel";
import { PhotoInputPanel } from "@/components/features/quickadd/PhotoInputPanel";
import { ManualInputPanel } from "@/components/features/quickadd/ManualInputPanel";
import { ParsedFieldsCard } from "@/components/features/quickadd/ParsedFieldsCard";
import { DurationChips, type DurationValue } from "@/components/features/quickadd/DurationChips";
import { SplitTimelineCard } from "@/components/features/quickadd/SplitTimelineCard";
import { toParsedRequest, toQuickTaskSummary } from "@/components/features/quickadd/toParsedRequest";
import type { ParsedRequest } from "@/components/features/quickadd/types";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";
import { createClient } from "@/lib/supabase/client";
import { previewQuickTaskPlacement, confirmQuickTask, type QuickTaskDraft } from "@/lib/supabase/quickTasks";
import { XIcon } from "@/components/ui/icons";

// `/ai` — 빠른 입력 (ui_designs/10_voice_input.png, 11_split.png)
const HOME_ROUTE = "/home";

const DURATION_MINUTES: Record<Exclude<DurationValue, "custom">, number> = {
  1: 60,
  2: 120,
  3: 180,
};
const DEFAULT_DURATION: DurationValue = 2;

function guessDuration(estimatedMinutes: number | null): DurationValue {
  if (estimatedMinutes === null) return DEFAULT_DURATION;
  if (estimatedMinutes <= 75) return 1;
  if (estimatedMinutes <= 150) return 2;
  return 3;
}

type CapturedTask = {
  task: AnalyzedQuickTask;
  source: "voice" | "photo" | "manual";
  transcript?: string;
};

export default function QuickAddPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<"capture" | "result">("capture");
  const [activeMethod, setActiveMethod] = useState<QuickAddMethod>("voice");
  const [captured, setCaptured] = useState<CapturedTask | null>(null);
  const [duration, setDuration] = useState<DurationValue>(DEFAULT_DURATION);
  const [parsedRequest, setParsedRequest] = useState<ParsedRequest | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  function handleChangeMethod(method: QuickAddMethod) {
    setActiveMethod(method);
    setCaptured(null);
    setParsedRequest(null);
    setPlaceError(null);
  }

  function handleCaptured(
    task: AnalyzedQuickTask,
    meta: { source: "voice" | "photo" | "manual"; transcript?: string }
  ) {
    setCaptured({ task, source: meta.source, transcript: meta.transcript });
    setDuration(guessDuration(task.estimatedMinutes));
    setPlaceError(null);
  }

  function currentMinutes(): number {
    if (duration === "custom") return captured?.task.estimatedMinutes ?? 60;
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
      source: captured.source,
      rawInput: captured.transcript ?? null,
    };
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

  if (phase === "result" && parsedRequest) {
    const durationLabel = duration === "custom" ? "직접" : `${duration}h`;
    return (
      <div className="flex flex-1 flex-col">
        <div className="px-6 pt-6">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">자동 배치 결과</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {parsedRequest.title} · {durationLabel} → {parsedRequest.sessions.length}회
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {parsedRequest.sessions.length > 0 ? (
            <SplitTimelineCard sessions={parsedRequest.sessions} />
          ) : (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
              아직 배치할 빈 시간을 찾지 못했어요.
            </div>
          )}

          <p className="mt-6 text-sm font-semibold text-slate-500 dark:text-slate-400">배치 이유</p>
          <div className="mt-3 flex flex-col gap-3">
            {parsedRequest.reasons.map((reason) => (
              <div
                key={reason.tag}
                className="flex items-center gap-3 rounded-2xl border border-slate-100 dark:border-slate-800 p-4"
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

          {placeError && (
            <div className="mt-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {placeError}
            </div>
          )}
          {saveError && (
            <div className="mt-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {saveError}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 px-6 pb-8 pt-4">
          <button
            type="button"
            onClick={runPlacementPreview}
            disabled={isPlacing || isSaving}
            className="rounded-2xl bg-slate-100 dark:bg-slate-800 px-6 py-4 text-base font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
          >
            {isPlacing ? "재배치 중..." : "다시 배치"}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isPlacing || isSaving}
            className="flex-1 rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isSaving ? "저장 중..." : "이대로 확정"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-6 pt-6">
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

      <div className="flex-1 overflow-y-auto px-6 py-6">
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
            <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-4">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                인식 완료
              </span>
              <p className="mt-3 text-base leading-7 text-slate-900 dark:text-slate-50">
                &quot;{captured.transcript}&quot;
              </p>
            </div>
          )}

          {captured && (
            <>
              {captured.task.mockMode && (
                <span className="w-fit rounded-full bg-amber-100 dark:bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                  테스트 모드(목 데이터)
                </span>
              )}
              <ParsedFieldsCard request={toQuickTaskSummary(captured.task)} />
              <DurationChips value={duration} onChange={setDuration} />

              {placeError && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                  {placeError}
                </div>
              )}

              <button
                type="button"
                onClick={runPlacementPreview}
                disabled={isPlacing}
                className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
              >
                {isPlacing ? "배치 계산 중..." : "자동 배치 결과 보기 →"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
