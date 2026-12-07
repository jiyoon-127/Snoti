"use client";

import { useShowPlacementReasons } from "@/hooks/useShowPlacementReasons";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MethodTabs, type QuickAddMethod } from "@/components/features/quickadd/MethodTabs";
import { VoiceInputPanel } from "@/components/features/quickadd/VoiceInputPanel";
import { PhotoInputPanel } from "@/components/features/quickadd/PhotoInputPanel";
import { ManualInputPanel } from "@/components/features/quickadd/ManualInputPanel";
import { ParsedFieldsCard } from "@/components/features/quickadd/ParsedFieldsCard";
import {
  DurationChips,
  durationToMinutes,
  minutesToDuration,
  type DurationValue,
} from "@/components/features/quickadd/DurationChips";
import { SplitTimelineCard } from "@/components/features/quickadd/SplitTimelineCard";
import { AppointmentWhenCard } from "@/components/features/quickadd/AppointmentWhenCard";
import { toParsedRequest, toQuickTaskSummary } from "@/components/features/quickadd/toParsedRequest";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";
import { createClient } from "@/lib/supabase/client";
import { logRebalanceChoice } from "@/lib/supabase/pilotEvents";
import {
  previewQuickTaskPlacement,
  confirmQuickTask,
  type QuickTaskDraft,
  type QuickTaskPlacement,
} from "@/lib/supabase/quickTasks";
import { confirmQuickTaskManual } from "@/lib/supabase/manualPlacement";
import {
  previewAppointmentRebalance,
  confirmAppointmentWithRebalance,
  type AppointmentRebalancePreview,
} from "@/lib/supabase/appointmentRebalance";
import { allDayRange } from "@/lib/scheduling/appointmentRebalance";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { WeekSlotPicker } from "@/components/features/schedule/WeekSlotPicker";
import { XIcon, ChevronLeftIcon } from "@/components/ui/icons";
import { formatMinutesKorean } from "@/lib/duration";
import {
  buildCurrentWeek,
  toTimeRangeLabel,
  weekdayLabel,
  addMinutesToIso,
  toDateLabel,
  withCourseBracket,
} from "@/lib/scheduling/format";

// `/ai` — 빠른 입력 (ui_designs/10_voice_input.png, 11_split.png)
const HOME_ROUTE = "/home";

const ALL_DAY_MINUTES = 24 * 60;

// 언제인지(날짜나 시각) 말하지 않은 약속이면 결과 카드 아래에서 되묻는다.
function needsAppointmentWhen(task: AnalyzedQuickTask): boolean {
  return task.category === "appointment" && (!task.dueAt || task.dueAt.includes("T23:59:00"));
}

type CapturedTask = {
  task: AnalyzedQuickTask;
  source: "voice" | "photo" | "manual";
  transcript?: string;
};

export default function QuickAddPage() {
  const router = useRouter();
  // 배치 이유 표시 여부 — 지금은 모두에게 보여준다(A/B 실험은 접음, useShowPlacementReasons 참고).
  const showReasons = useShowPlacementReasons();
  const [phase, setPhase] = useState<"capture" | "result" | "manual-place" | "appointment-review">("capture");
  const [activeMethod, setActiveMethod] = useState<QuickAddMethod>("voice");
  const [captured, setCaptured] = useState<CapturedTask | null>(null);
  // 한 번에 할 일을 여러 개 말했을 때 아직 확인하지 않은 나머지 — 지금 것을 저장하거나 건너뛰면 다음 것을 보여준다.
  const [pendingTasks, setPendingTasks] = useState<CapturedTask[]>([]);
  const [taskCount, setTaskCount] = useState(1);
  // 음성/사진 인식이 틀렸을 때(예: 과목명을 잘못 알아들음) 바로 고칠 수 있게 하는 수정 모드.
  const [isEditing, setIsEditing] = useState(false);
  // "언제 약속이에요?" 카드를 띄울지 — 인식 직후에 정하고, 날짜·시각을 고르는 동안엔 계속 띄워둔다
  // (시각을 넣자마자 카드가 사라지면 고치기 어렵다).
  const [isAskingWhen, setIsAskingWhen] = useState(false);
  const [duration, setDuration] = useState<DurationValue | null>(null);
  const [customDurationMinutes, setCustomDurationMinutes] = useState("");
  const [placement, setPlacement] = useState<QuickTaskPlacement | null>(null);
  // 마감이 임박해 "덜 급한 공부를 미루는 안"이 있을 때 그걸 고를지 — 결과 화면에서 사용자가 고른다.
  const [useSqueeze, setUseSqueeze] = useState(false);
  // 자동 배치로 다 못 넣은 시간을 직접 고르는 중이면 그 분 수(null이면 일정 전체를 직접 고르는 기존 흐름).
  const [remainderMinutes, setRemainderMinutes] = useState<number | null>(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // "직접 시간 고르기" — AI 자동 배치 대신 주간 시간표에서 사용자가 직접 빈 칸을 탭해서 고르는 흐름.
  const [weekOffset, setWeekOffset] = useState(0);
  const [weekBlocks, setWeekBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [weekLoadError, setWeekLoadError] = useState<string | null>(null);
  const [manualStartsAt, setManualStartsAt] = useState<string | null>(null);

  // 약속을 넣기 전에 "그 시간에 있던 공부를 어디로 옮길지" 미리 계산한 결과 — 확인 화면에서 보여주고
  // 그대로 확정한다. 하루 종일 약속이면 appointmentDraft의 시각이 그날 0시·24시간으로 바뀌어 있다.
  const [appointmentDraft, setAppointmentDraft] = useState<QuickTaskDraft | null>(null);
  const [appointmentPreview, setAppointmentPreview] = useState<AppointmentRebalancePreview | null>(null);

  function handleChangeMethod(method: QuickAddMethod) {
    setActiveMethod(method);
    setCaptured(null);
    setPendingTasks([]);
    setTaskCount(1);
    setPlacement(null);
    setPlaceError(null);
    setIsEditing(false);
  }

  // 이미 아는 예상 시간(직접 입력, 또는 음성/사진에서 언급된 경우)을 시간 카드에 미리 채운다.
  function resetDuration(task: AnalyzedQuickTask) {
    const initial = minutesToDuration(task.estimatedMinutes);
    setDuration(initial.duration);
    setCustomDurationMinutes(initial.customMinutes);
  }

  function handleCaptured(
    task: AnalyzedQuickTask,
    meta: { source: "voice" | "photo" | "manual"; transcript?: string }
  ) {
    const others = task.otherTasks ?? [];
    setPendingTasks(others.map((other) => ({ task: other, source: meta.source, transcript: meta.transcript })));
    setTaskCount(others.length + 1);
    showTask({ task, source: meta.source, transcript: meta.transcript });
  }

  function showTask(next: CapturedTask) {
    // 음성/사진은 AI가 추측한 "한 번에/나눠서" 대신 기본을 나눠서로 두고, 시간 카드의 "한 번에" 체크로 바꾸게 한다.
    // 직접 입력은 폼에서 이미 골랐으니 그대로 쓴다. 약속은 한 덩어리라 나누지 않는다.
    const task =
      next.source === "manual" ? next.task : { ...next.task, prefersSplit: next.task.category !== "appointment" };
    setCaptured({ ...next, task });
    setIsAskingWhen(needsAppointmentWhen(task));
    resetDuration(task);
    setPlaceError(null);
    setIsEditing(false);
  }

  // 지금 일정을 저장했거나 건너뛴 뒤 — 남은 할 일이 있으면 그걸 보여주고, 없으면 홈으로 간다.
  function finishTask() {
    const [next, ...rest] = pendingTasks;
    if (!next) {
      router.push(HOME_ROUTE);
      return;
    }
    setPendingTasks(rest);
    showTask(next);
    setPhase("capture");
    setPlacement(null);
    setRemainderMinutes(null);
    setAppointmentDraft(null);
    setAppointmentPreview(null);
    setManualStartsAt(null);
    setIsSaving(false);
    setSaveError(null);
  }

  // "수정" 폼(ManualInputPanel)에서 다시 제출됐을 때 — 원래 인식 출처(voice/photo)는 그대로 두고
  // (위에 "인식 완료" 문구·원문은 계속 보여주려고) 값만 바꿔치기한다.
  function handleEditSubmit(task: AnalyzedQuickTask) {
    setCaptured((current) => (current ? { ...current, task } : { task, source: "manual" }));
    setIsAskingWhen(needsAppointmentWhen(task));
    resetDuration(task);
    setPlaceError(null);
    setIsEditing(false);
  }

  // 시간 카드에서 고른 값(이미 아는 값이면 미리 채워져 있다). 아직 안 골랐으면 null — 임의의 값으로 채우지 않는다.
  function selectedMinutes(): number | null {
    return durationToMinutes(duration, customDurationMinutes);
  }

  function handleOneSessionChange(oneSession: boolean) {
    setCaptured((current) => (current ? { ...current, task: { ...current.task, prefersSplit: !oneSession } } : current));
  }

  function handleSkipPlacementChange(skip: boolean) {
    setCaptured((current) => (current ? { ...current, task: { ...current.task, skipPlacement: skip } } : current));
  }

  // 시간이 필요한 화면은 시간을 고른 뒤에만 열리므로(아래 needsDurationChoice) 여기서는 값이 있다.
  function currentMinutes(): number {
    return selectedMinutes() ?? 0;
  }

  function buildDraft(): QuickTaskDraft | null {
    if (!captured) return null;
    return {
      title: captured.task.title,
      category: captured.task.category,
      courseId: captured.task.courseId,
      dueAt: captured.task.dueAt,
      estimatedMinutes: selectedMinutes(),
      prefersSplit: captured.task.prefersSplit,
      skipPlacement: captured.task.skipPlacement ?? false,
      source: captured.source,
      rawInput: captured.transcript ?? null,
    };
  }

  // "배치 안 함"을 고른 과제 — 자동 배치 미리보기 없이 바로 등록만 한다(confirmQuickTask가
  // draft.skipPlacement를 보고 공부 시간은 저장하지 않는다).
  // 요약 화면의 "공부 시간은 배치 안 함" 체크도 이 버튼으로 이어진다 — 그땐 예상 시간 없이 skipPlacement로 저장한다.
  async function handleConfirmNoPlacement() {
    const built = buildDraft();
    if (!built) return;
    const draft = { ...built, skipPlacement: true };

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmQuickTask(supabase, draft);
      finishTask();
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
      const result = await previewQuickTaskPlacement(supabase, draft);
      setPlacement(result);
      setUseSqueeze(result.squeeze !== null);
      setPhase("result");
    } catch (error) {
      setPlaceError(error instanceof Error ? error.message : "배치 계산 중 오류가 발생했어요.");
    } finally {
      setIsPlacing(false);
    }
  }

  // 자동 배치 결과를 확정한다. remainder가 있으면 못 넣은 시간을 사용자가 고른 시각에 같이 넣는다.
  async function handleConfirm(remainder?: { startsAt: string; minutes: number }) {
    const draft = buildDraft();
    if (!draft) return;

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmQuickTask(supabase, draft, { squeeze: useSqueeze, remainder });
      if (placement?.squeeze) {
        await logRebalanceChoice(
          supabase,
          "deadline_squeeze",
          useSqueeze ? "moved_study" : "kept",
          placement.squeeze.moves.length
        );
      }
      finishTask();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  // 시간을 말하지 않았으면 고를 때까지 다음 단계로 못 간다("과제만 등록"과 "하루 비우기"는 시간이 필요 없다).
  const needsDurationChoice = Boolean(captured) && !captured?.task.skipPlacement && selectedMinutes() === null;

  // 약속인데 시각까지 정해진 경우(23:59는 "시각 모름" 기본값이라 제외) — 빈 시간을 찾을 필요 없이
  // 그 시각 그대로 바로 확정한다.
  const hasExactAppointmentTime =
    captured?.task.category === "appointment" &&
    !!captured.task.dueAt &&
    !captured.task.dueAt.includes("T23:59:00");

  function handleAppointmentWhenChange(dueAt: string) {
    setCaptured((current) => (current ? { ...current, task: { ...current.task, dueAt } } : current));
    setSaveError(null);
  }

  // 날짜도 모르는 약속은 날짜를 고르기 전까지 버튼을 숨긴다 — 안 그러면 "자동 배치"를 눌러
  // 약속이 공부처럼 아무 빈 시간에나 들어가 버린다.
  const isMissingAppointmentDate = captured?.task.category === "appointment" && !captured.task.dueAt;

  // 약속 날짜는 아는데 시각을 모를 때("내일 약속 생겼어") — 그날을 통째로 비우는 선택지를 준다.
  const appointmentDateOnly =
    captured?.task.category === "appointment" && captured.task.dueAt && !hasExactAppointmentTime
      ? captured.task.dueAt.slice(0, 10)
      : null;

  // 약속을 바로 저장하지 않고, 먼저 그 시간과 겹치는 공부가 있는지 본다. 없으면 그대로 저장하고,
  // 있으면 "이렇게 옮길게요" 확인 화면으로 넘어간다 — 겹친 걸 나중에 캘린더에서 하나씩 고치지 않아도 된다.
  async function handleConfirmAppointment(options?: { allDay?: boolean }) {
    const baseDraft = buildDraft();
    if (!baseDraft?.dueAt) return;

    const draft: QuickTaskDraft = options?.allDay
      ? { ...baseDraft, dueAt: allDayRange(baseDraft.dueAt.slice(0, 10)).startsAt, estimatedMinutes: ALL_DAY_MINUTES }
      : baseDraft;
    const range = {
      startsAt: draft.dueAt!,
      endsAt: addMinutesToIso(draft.dueAt!, draft.estimatedMinutes ?? currentMinutes()),
    };

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      const preview = await previewAppointmentRebalance(supabase, range);
      if (preview.moves.length === 0 && preview.stuck.length === 0) {
        await confirmAppointmentWithRebalance(supabase, draft, null);
        finishTask();
        return;
      }
      setAppointmentDraft(draft);
      setAppointmentPreview(preview);
      setPhase("appointment-review");
      setIsSaving(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  async function handleConfirmAppointmentReview(moveStudy: boolean) {
    if (!appointmentDraft) return;

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmAppointmentWithRebalance(supabase, appointmentDraft, moveStudy ? appointmentPreview : null);
      await logRebalanceChoice(
        supabase,
        "appointment",
        moveStudy ? "moved_study" : "appointment_only",
        appointmentPreview?.moves.length ?? 0
      );
      finishTask();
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

  function openManualPlace(remainder: number | null = null) {
    setRemainderMinutes(remainder);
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
    if (remainderMinutes !== null) {
      await handleConfirm({ startsAt: manualStartsAt, minutes: remainderMinutes });
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmQuickTaskManual(supabase, draft, manualStartsAt);
      finishTask();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장 중 오류가 발생했어요.");
      setIsSaving(false);
    }
  }

  if (phase === "appointment-review" && appointmentDraft && appointmentPreview) {
    const isAllDay = appointmentDraft.estimatedMinutes === ALL_DAY_MINUTES;
    const appointmentLabel = isAllDay
      ? `${toDateLabel(appointmentDraft.dueAt!)} 하루 종일`
      : `${toDateLabel(appointmentDraft.dueAt!)} ${toTimeRangeLabel(
          appointmentDraft.dueAt!,
          addMinutesToIso(appointmentDraft.dueAt!, appointmentDraft.estimatedMinutes ?? currentMinutes())
        )}`;
    const hasMoves = appointmentPreview.moves.length > 0;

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
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">공부 일정 미리 옮기기</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              약속 시간에 잡혀 있던 공부를 빈 시간으로 옮길게요
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="rounded-xl bg-violet-50 dark:bg-violet-500/10 px-4 py-3">
            <p className="text-xs font-semibold text-violet-500 dark:text-violet-400">새 약속</p>
            <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">{appointmentDraft.title}</p>
            <p className="text-sm text-slate-600 dark:text-slate-300">{appointmentLabel}</p>
          </div>

          {hasMoves && (
            <>
              <p className="mt-6 text-sm font-semibold text-slate-500 dark:text-slate-400">
                옮길 공부 {appointmentPreview.moves.length}개
              </p>
              <div className="mt-2 flex flex-col gap-2">
                {appointmentPreview.moves.map(({ block, placed }) => (
                  <div key={block.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4">
                    <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                      {withCourseBracket(block.courseName, block.title)}
                    </p>
                    <p className="mt-1 text-sm text-slate-400 line-through dark:text-slate-500">
                      {toDateLabel(block.startsAt)} {toTimeRangeLabel(block.startsAt, block.endsAt)}
                    </p>
                    {placed.map((session) => (
                      <p
                        key={session.startsAt}
                        className="text-sm font-semibold text-sky-600 dark:text-sky-400"
                      >
                        → {toDateLabel(session.startsAt)} {toTimeRangeLabel(session.startsAt, session.endsAt)}
                      </p>
                    ))}
                    {showReasons && placed.length > 0 && placed[0].reasons.length > 0 && (
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                        {placed[0].reasons.map((reason) => reason.description).join(" · ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {appointmentPreview.stuck.length > 0 && (
            <div className="mt-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
              <p className="font-semibold">빈 시간이 부족해서 못 옮긴 공부가 있어요</p>
              {appointmentPreview.stuck.map((block) => (
                <p key={block.id} className="mt-1">
                  · {withCourseBracket(block.courseName, block.title)} ({toDateLabel(block.startsAt)}{" "}
                  {toTimeRangeLabel(block.startsAt, block.endsAt)})
                </p>
              ))}
              <p className="mt-1">원래 시간에 그대로 둘게요. 캘린더에서 직접 옮기거나 지워주세요.</p>
            </div>
          )}

          {saveError && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {saveError}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={() => handleConfirmAppointmentReview(true)}
            disabled={isSaving}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isSaving ? "저장 중..." : hasMoves ? "약속 추가하고 공부 옮기기" : "약속 추가하기"}
          </button>
          {hasMoves && (
            <button
              type="button"
              onClick={() => handleConfirmAppointmentReview(false)}
              disabled={isSaving}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300 disabled:opacity-60"
            >
              약속만 추가 (공부는 그대로)
            </button>
          )}
        </div>
      </div>
    );
  }

  // 결과 화면에서 지금 고른 안 — "덜 급한 공부 미루기"를 골랐으면 그 안, 아니면 기본 배치.
  const activePlan = placement ? (useSqueeze && placement.squeeze ? placement.squeeze : placement) : null;
  const squeezeMoves = useSqueeze && placement?.squeeze ? placement.squeeze.moves : [];

  if (phase === "manual-place" && captured) {
    const days = buildCurrentWeek(weekOffset);
    const weekLabel =
      weekOffset === 0
        ? "이번 주"
        : `${days[0].dateIso.slice(5).replace("-", "/")} ~ ${days[days.length - 1].dateIso.slice(5).replace("-", "/")}`;
    const pickMinutes = remainderMinutes ?? currentMinutes();
    // 남은 시간을 고를 때는 아직 저장 전인 자동 배치 결과(와 미룬 공부의 새 자리)도 찬 시간으로 보여준다.
    const pickerBlocks =
      weekBlocks && remainderMinutes !== null && activePlan
        ? [
            ...weekBlocks.filter((block) => !squeezeMoves.some((move) => move.block.id === block.id)),
            ...[...activePlan.placed, ...squeezeMoves.flatMap((move) => move.placed)].map(
              (block): UiScheduleBlock => ({
                id: `preview-${block.startsAt}`,
                startsAt: block.startsAt,
                endsAt: block.endsAt,
                tone: "study",
                title: block.title,
                isAiPlaced: true,
                status: "scheduled",
              })
            ),
          ]
        : weekBlocks;

    return (
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-6">
          <button
            type="button"
            onClick={() => setPhase(remainderMinutes !== null ? "result" : "capture")}
            aria-label="뒤로"
            className="text-slate-400 dark:text-slate-500"
          >
            <XIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
              {remainderMinutes !== null ? "남은 시간 직접 고르기" : "직접 시간 고르기"}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {captured.task.title} · {formatMinutesKorean(pickMinutes)}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6">
          {weekLoadError && (
            <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {weekLoadError}
            </div>
          )}

          {pickerBlocks === null ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
          ) : (
            <WeekSlotPicker
              weekDays={days}
              blocks={pickerBlocks}
              durationMinutes={pickMinutes}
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
              {toTimeRangeLabel(manualStartsAt, addMinutesToIso(manualStartsAt, pickMinutes))}에 배치할게요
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

  if (phase === "result" && captured && placement && activePlan) {
    const parsedRequest = toParsedRequest(captured.task, activePlan, captured.transcript);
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
          {placement.squeeze && (
            <div className="mb-4 rounded-xl border border-violet-100 dark:border-violet-500/20 bg-violet-50 dark:bg-violet-500/10 p-4">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                마감이 가까워서 빈 시간이 모자라요
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                마감이 더 늦은 공부 {placement.squeeze.moves.length}개를 뒤로 미루면{" "}
                {formatMinutesKorean(placement.unplacedMinutes - placement.squeeze.unplacedMinutes)}을 더 넣을 수 있어요.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                {placement.squeeze.moves.map(({ block, placed }) => (
                  <div key={block.id} className="rounded-lg bg-white dark:bg-slate-900 px-3 py-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      {withCourseBracket(block.courseName, block.title)}
                    </p>
                    <p className="text-xs text-slate-400 line-through dark:text-slate-500">
                      {toDateLabel(block.startsAt)} {toTimeRangeLabel(block.startsAt, block.endsAt)}
                    </p>
                    {placed.map((session) => (
                      <p key={session.startsAt} className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                        → {toDateLabel(session.startsAt)} {toTimeRangeLabel(session.startsAt, session.endsAt)}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setUseSqueeze(true)}
                  className={
                    useSqueeze
                      ? "flex-1 rounded-xl bg-violet-500 py-3 text-sm font-bold text-white"
                      : "flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
                  }
                >
                  미루고 넣기
                </button>
                <button
                  type="button"
                  onClick={() => setUseSqueeze(false)}
                  className={
                    !useSqueeze
                      ? "flex-1 rounded-xl bg-violet-500 py-3 text-sm font-bold text-white"
                      : "flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
                  }
                >
                  그대로 두기
                </button>
              </div>
            </div>
          )}

          {parsedRequest.sessions.length > 0 && <SplitTimelineCard sessions={parsedRequest.sessions} />}

          {activePlan.unplacedMinutes > 0 && (
            <div className="mt-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
              <p>빈 시간이 부족해 {formatMinutesKorean(activePlan.unplacedMinutes)}은 못 넣었어요.</p>
              <button
                type="button"
                onClick={() => openManualPlace(activePlan.unplacedMinutes)}
                disabled={isPlacing || isSaving}
                className="mt-2 w-full rounded-xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-slate-900 py-3 text-sm font-bold text-amber-700 dark:text-amber-300 disabled:opacity-60"
              >
                남은 {formatMinutesKorean(activePlan.unplacedMinutes)} 직접 시간 잡기
              </button>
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
            onClick={() => handleConfirm()}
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

          {captured && taskCount > 1 && (
            <div className="rounded-xl bg-amber-50 p-4 dark:bg-amber-500/10">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                할 일이 {taskCount}개 있어요 · {taskCount - pendingTasks.length}번째 확인 중
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {pendingTasks.length > 0
                  ? `다음: ${pendingTasks[0].task.title}. 이 화면을 닫으면 아직 확인하지 않은 일정은 저장되지 않아요.`
                  : "마지막 일정이에요."}
              </p>
              <button
                type="button"
                onClick={finishTask}
                disabled={isSaving || isPlacing}
                className="mt-2 text-sm font-semibold text-amber-700 underline disabled:opacity-60 dark:text-amber-300"
              >
                이 일정은 건너뛰기
              </button>
            </div>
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
              {/* 스크롤 없이 바로 보이게 요약 카드 바로 아래에 둔다. 체크하면 예상 시간 칸이 사라지고 "과제만 등록하기"로 바뀐다. */}
              {captured.task.category === "course" && (
                <label className="-mt-1 flex items-center gap-2 px-1 text-sm text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={captured.task.skipPlacement ?? false}
                    onChange={(event) => handleSkipPlacementChange(event.target.checked)}
                    className="h-4 w-4 accent-sky-500"
                  />
                  공부 시간은 배치 안 함
                </label>
              )}
              {isAskingWhen && captured.task.category === "appointment" && (
                <AppointmentWhenCard dueAt={captured.task.dueAt} onChange={handleAppointmentWhenChange} />
              )}
              {/* 음성·사진은 알아들은 시간을 미리 채워 항상 보여주고 "한 번에" 체크도 같이 받는다.
                  직접 입력은 폼에서 이미 받았으니 시간이 비었을 때만 묻는다. */}
              {(captured.source !== "manual" || captured.task.estimatedMinutes == null) &&
                !isMissingAppointmentDate &&
                !captured.task.skipPlacement && (
                  <DurationChips
                    value={duration}
                    onChange={setDuration}
                    customMinutes={customDurationMinutes}
                    onCustomMinutesChange={setCustomDurationMinutes}
                    heading={captured.task.estimatedMinutes == null ? "✨ 한 가지만 더" : "✨ 확인해 주세요"}
                    oneSession={
                      captured.task.category === "appointment"
                        ? undefined
                        : { checked: !captured.task.prefersSplit, onChange: handleOneSessionChange }
                    }
                  />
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

              {isMissingAppointmentDate ? (
                <p className="text-center text-sm text-slate-400 dark:text-slate-500">
                  날짜를 고르면 그날 공부를 미리 옮겨드려요
                </p>
              ) : hasExactAppointmentTime ? (
                <button
                  type="button"
                  onClick={() => handleConfirmAppointment()}
                  disabled={isSaving || needsDurationChoice}
                  className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
                >
                  {isSaving ? "확인 중..." : "이 시간으로 약속 추가하기"}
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
                  {appointmentDateOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleConfirmAppointment({ allDay: true })}
                        disabled={isSaving}
                        className="w-full rounded-xl bg-violet-500 py-4 text-base font-bold text-white disabled:opacity-60"
                      >
                        {isSaving
                          ? "확인 중..."
                          : `${toDateLabel(`${appointmentDateOnly}T12:00:00+09:00`)} 하루 비우고 공부 옮기기`}
                      </button>
                      <p className="-mt-2 text-xs text-slate-400 dark:text-slate-500">
                        약속 시간을 알면 위에서 시각을 넣어주세요. 그 시간의 공부만 옮겨드려요.
                      </p>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={runPlacementPreview}
                    disabled={isPlacing || needsDurationChoice}
                    className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
                  >
                    {isPlacing ? "배치 계산 중..." : "자동 배치 결과 보기 →"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openManualPlace()}
                    disabled={needsDurationChoice}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300 disabled:opacity-60"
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
