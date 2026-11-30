"use client";

import { afterStudySave } from "@/lib/google-calendar/client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useShowPlacementReasons } from "@/hooks/useShowPlacementReasons";
import { ChevronLeftIcon, SparkleIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { WeekSlotPicker } from "@/components/features/schedule/WeekSlotPicker";
import { createClient } from "@/lib/supabase/client";
import { loadAssignmentDetail, type AssignmentDetail } from "@/lib/supabase/courses";
import { loadScheduleBlocks, type UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import {
  previewAssignmentPlacement,
  confirmAssignmentPlacement,
  confirmAssignmentManual,
} from "@/lib/supabase/assignmentPlacement";
import type { PlacedBlock } from "@/lib/scheduling/placeStudyBlocks";
import { formatMinutesKorean } from "@/lib/duration";
import { formatKoreanDateWithWeekday } from "@/lib/syllabus/formatCourse";
import {
  addMinutesToIso,
  buildCurrentWeek,
  toDateLabel,
  toTimeRangeLabel,
  weekdayLabel,
} from "@/lib/scheduling/format";

// `/assignments/[assignmentId]/place` — 이미 등록한 과제에 공부 시간을 잡는다.
// 얼마나 걸릴지 고른 뒤, AI가 빈 시간을 찾아주거나(자동) 주간 시간표에서 직접 고른다.
const MINUTE_OPTIONS = [30, 60, 120, 180];
const DEFAULT_MINUTES = 60;

export default function AssignmentPlacePage({ params }: { params: Promise<{ assignmentId: string }> }) {
  const router = useRouter();
  const { assignmentId } = use(params);
  const detailRoute = `/assignments/${assignmentId}`;
  // 배치 이유 표시 여부 — 지금은 모두에게 보여준다(A/B 실험은 접음, useShowPlacementReasons 참고).
  const showReasons = useShowPlacementReasons();

  const [assignment, setAssignment] = useState<AssignmentDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(DEFAULT_MINUTES);
  const [mode, setMode] = useState<"choose" | "auto" | "manual">("choose");
  const [error, setError] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  const [preview, setPreview] = useState<{ placed: PlacedBlock[]; unplacedMinutes: number } | null>(null);

  const [weekOffset, setWeekOffset] = useState(0);
  const [weekBlocks, setWeekBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [manualStartsAt, setManualStartsAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAssignmentDetail(createClient(), assignmentId)
      .then((result) => {
        if (cancelled) return;
        if (result) setAssignment(result);
        else setLoadError("과제를 찾을 수 없어요.");
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "과제를 불러오지 못했어요.");
      });
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  async function runPreview() {
    if (!assignment) return;
    setMode("auto");
    setIsWorking(true);
    setError(null);
    try {
      setPreview(await previewAssignmentPlacement(createClient(), assignment, minutes));
    } catch (err) {
      setError(err instanceof Error ? err.message : "배치를 계산하지 못했어요.");
      setPreview(null);
    } finally {
      setIsWorking(false);
    }
  }

  async function handleConfirmAuto() {
    if (!assignment || !preview) return;
    setIsWorking(true);
    setError(null);
    try {
      await confirmAssignmentPlacement(createClient(), assignment, preview.placed);
      router.push(await afterStudySave(detailRoute));
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장하지 못했어요.");
      setIsWorking(false);
    }
  }

  async function loadWeek(offset: number) {
    setWeekBlocks(null);
    try {
      const days = buildCurrentWeek(offset);
      setWeekBlocks(
        await loadScheduleBlocks(createClient(), { from: days[0].dateIso, to: days[days.length - 1].dateIso })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "일정을 불러오지 못했어요.");
    }
  }

  function openManual() {
    setMode("manual");
    setError(null);
    setManualStartsAt(null);
    setWeekOffset(0);
    loadWeek(0);
  }

  function changeWeek(delta: number) {
    const next = weekOffset + delta;
    setWeekOffset(next);
    setManualStartsAt(null);
    loadWeek(next);
  }

  async function handleConfirmManual() {
    if (!assignment || !manualStartsAt) return;
    setIsWorking(true);
    setError(null);
    try {
      await confirmAssignmentManual(createClient(), assignment, manualStartsAt, minutes);
      router.push(detailRoute);
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장하지 못했어요.");
      setIsWorking(false);
    }
  }

  if (!loadError && !assignment) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const header = (title: string, onBack: () => void) => (
    <div className="flex items-start gap-3 px-4 pt-6">
      <button type="button" onClick={onBack} aria-label="뒤로" className="mt-1 text-slate-400 dark:text-slate-500">
        <ChevronLeftIcon className="h-5 w-5" />
      </button>
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">{title}</h1>
        {assignment && (
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            [{assignment.courseName}] {assignment.title} · {formatMinutesKorean(minutes)}
          </p>
        )}
      </div>
    </div>
  );

  const errorBox = (error || loadError) && (
    <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
      {error ?? loadError}
    </div>
  );

  if (mode === "manual") {
    const days = buildCurrentWeek(weekOffset);
    const weekLabel =
      weekOffset === 0
        ? "이번 주"
        : `${days[0].dateIso.slice(5).replace("-", "/")} ~ ${days[days.length - 1].dateIso.slice(5).replace("-", "/")}`;
    return (
      <div className="flex flex-1 flex-col">
        {header("직접 시간 고르기", () => setMode("choose"))}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          {weekBlocks === null ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
          ) : (
            <WeekSlotPicker
              weekDays={days}
              blocks={weekBlocks}
              durationMinutes={minutes}
              selectedStartsAt={manualStartsAt}
              onPick={setManualStartsAt}
              onPrevWeek={() => changeWeek(-1)}
              onNextWeek={() => changeWeek(1)}
              weekLabel={weekLabel}
            />
          )}
          {manualStartsAt && (
            <div className="mt-4 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
              {weekdayLabel(manualStartsAt)}요일 {toTimeRangeLabel(manualStartsAt, addMinutesToIso(manualStartsAt, minutes))}에
              잡을게요
            </div>
          )}
          {errorBox}
        </div>
        <div className="px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={handleConfirmManual}
            disabled={!manualStartsAt || isWorking}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isWorking ? "저장 중..." : "이 시간으로 확정"}
          </button>
        </div>
      </div>
    );
  }

  if (mode === "auto") {
    return (
      <div className="flex flex-1 flex-col">
        {header("자동 배치 결과", () => setMode("choose"))}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          {isWorking && !preview && <p className="text-sm text-slate-400 dark:text-slate-500">빈 시간을 찾는 중...</p>}
          {preview && preview.placed.length === 0 && (
            <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              마감 전에 넣을 빈 시간을 찾지 못했어요. 시간을 줄이거나 직접 골라주세요.
            </div>
          )}
          {preview && preview.placed.length > 0 && (
            <div className="flex flex-col gap-2">
              {preview.placed.map((session, index) => (
                <div key={session.startsAt} className="rounded-xl bg-sky-50 p-4 dark:bg-sky-500/10">
                  <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                    {toDateLabel(session.startsAt)} {toTimeRangeLabel(session.startsAt, session.endsAt)}
                    {preview.placed.length > 1 ? ` · ${index + 1}차` : ""}
                  </p>
                  {showReasons && session.reasons.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {session.reasons.map((reason) => reason.description).join(" · ")}
                    </p>
                  )}
                </div>
              ))}
              {preview.unplacedMinutes > 0 && (
                <p className="text-sm text-amber-600 dark:text-amber-400">
                  빈 시간이 부족해서 {formatMinutesKorean(preview.unplacedMinutes)}은 못 넣었어요.
                </p>
              )}
            </div>
          )}
          {errorBox}
        </div>
        <div className="flex items-center gap-3 px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={runPreview}
            disabled={isWorking}
            className="rounded-xl bg-slate-100 px-6 py-4 text-base font-bold text-slate-500 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-400"
          >
            다시 배치
          </button>
          <button
            type="button"
            onClick={handleConfirmAuto}
            disabled={isWorking || !preview || preview.placed.length === 0}
            className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isWorking && preview ? "저장 중..." : "이대로 확정"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      {header("공부 시간 잡기", () => router.push(detailRoute))}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        {assignment && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            마감 {assignment.dueDate ? formatKoreanDateWithWeekday(assignment.dueDate) : "없음"}
            {assignment.dueDate && assignment.dueTime ? ` ${assignment.dueTime}` : ""}
          </p>
        )}
        <p className="mt-6 text-sm font-semibold text-slate-600 dark:text-slate-300">얼마나 걸릴 것 같아요?</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {MINUTE_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setMinutes(option)}
              className={
                minutes === option
                  ? "rounded-full border border-sky-400 bg-sky-50 px-4 py-2 text-sm font-bold text-sky-600 dark:bg-sky-500/10 dark:text-sky-400"
                  : "rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400"
              }
            >
              {formatMinutesKorean(option)}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
          자동 배치는 길면 여러 번으로 나눠서 마감 전 빈 시간에 넣어요
        </p>
        {errorBox}
      </div>
      <div className="flex flex-col gap-3 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={runPreview}
          disabled={!assignment}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          <SparkleIcon className="h-4 w-4" />
          자동으로 배치하기
        </button>
        <button
          type="button"
          onClick={openManual}
          disabled={!assignment}
          className="w-full rounded-xl border border-slate-200 py-4 text-base font-bold text-slate-600 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300"
        >
          내가 직접 시간 고르기
        </button>
      </div>
    </div>
  );
}
