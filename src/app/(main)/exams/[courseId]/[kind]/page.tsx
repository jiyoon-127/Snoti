"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, SparkleIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import {
  loadExamPlanContext,
  updateExamPlanInputs,
  previewExamPlan,
  confirmExamPlan,
  type ExamPlanContext,
  type ExamPlanKind,
  type ExamPlanPreview,
} from "@/lib/supabase/examPlan";
import { formatMinutesKorean } from "@/lib/duration";
import { weekdayLabel, toTimeRangeLabel, toMonthDay } from "@/lib/scheduling/format";

// `/exams/[courseId]/[kind]` — 시험 탭에서 (대체 안 된) 시험 하나를 눌렀을 때. "시험 범위"/
// "예상 학습 시간"을 입력하면, AI가 시험일까지 어떻게 나눠 공부할지 계산해서 보여주고
// "시간표에 배치하기"를 누르면 그 계산대로 실제 공부 시간이 캘린더에 들어간다.
const BACK_ROUTE = "/exams";

function formatDateLabel(dateIso: string): string {
  const { month, day } = toMonthDay(`${dateIso}T00:00:00+09:00`);
  return `${month}월 ${day}일`;
}

export default function ExamPlanPage({
  params,
}: {
  params: Promise<{ courseId: string; kind: string }>;
}) {
  const router = useRouter();
  const { courseId, kind: kindParam } = use(params);
  const kind: ExamPlanKind = kindParam === "final" ? "final" : "midterm";

  const [context, setContext] = useState<ExamPlanContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [scopeDraft, setScopeDraft] = useState("");
  const [hoursDraft, setHoursDraft] = useState("");
  const [savingInputs, setSavingInputs] = useState(false);

  const [preview, setPreview] = useState<ExamPlanPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const result = await loadExamPlanContext(supabase, courseId, kind);
        if (!cancelled) {
          if (!result || !result.examDate) {
            setLoadError("시험 날짜를 찾을 수 없어요.");
          } else {
            setContext(result);
            setScopeDraft(result.scope ?? "");
            setHoursDraft(result.estimatedHours !== null ? String(result.estimatedHours) : "");
          }
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "시험 정보를 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [courseId, kind]);

  const parsedHours = Number(hoursDraft);
  const hasValidHours = hoursDraft.trim() !== "" && Number.isFinite(parsedHours) && parsedHours > 0;

  // 범위/시간을 저장한 뒤, 예상 학습 시간이 있으면 바로 AI 계산도 다시 돌려서 미리보기를 갱신한다.
  async function saveInputs(nextScope: string, nextHours: string) {
    if (!context) return;
    const scopeValue = nextScope.trim() || null;
    const hoursValue = (() => {
      const parsed = Number(nextHours);
      return nextHours.trim() !== "" && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    })();

    if (scopeValue === context.scope && hoursValue === context.estimatedHours) return;

    setSavingInputs(true);
    try {
      const supabase = createClient();
      await updateExamPlanInputs(supabase, courseId, kind, { scope: scopeValue, estimatedHours: hoursValue });
      setContext((current) => (current ? { ...current, scope: scopeValue, estimatedHours: hoursValue } : current));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "저장하지 못했어요.");
    } finally {
      setSavingInputs(false);
    }
  }

  useEffect(() => {
    if (!context || !context.examDate || !hasValidHours) {
      return;
    }
    let cancelled = false;

    async function loadPreview() {
      setIsLoadingPreview(true);
      setPreviewError(null);
      try {
        const supabase = createClient();
        const result = await previewExamPlan(supabase, {
          courseId: context!.courseId,
          courseName: context!.courseName,
          examLabel: context!.examLabel,
          examDate: context!.examDate!,
          estimatedHours: parsedHours,
          gradeWeightPercent: context!.gradeWeightPercent,
        });
        if (!cancelled) setPreview(result);
      } catch (error) {
        if (!cancelled) {
          setPreviewError(error instanceof Error ? error.message : "계산하지 못했어요.");
        }
      } finally {
        if (!cancelled) setIsLoadingPreview(false);
      }
    }

    loadPreview();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context?.examDate, hasValidHours, parsedHours]);

  async function handleConfirm() {
    if (!context || !preview || preview.placed.length === 0) return;
    setIsConfirming(true);
    setConfirmError(null);
    try {
      const supabase = createClient();
      await confirmExamPlan(supabase, { courseId: context.courseId, placed: preview.placed });
      setIsDone(true);
      router.push(BACK_ROUTE);
    } catch (error) {
      setConfirmError(error instanceof Error ? error.message : "시간표에 배치하지 못했어요.");
      setIsConfirming(false);
    }
  }

  if (!loadError && context === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(BACK_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">시험 대비 플랜</h1>
          {context && (
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {context.courseName} · {context.examLabel}
            </p>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {context && context.examDate && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-4">
                <p className="text-sm text-slate-400 dark:text-slate-500">시험일까지</p>
                <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
                  {formatDateLabel(context.examDate)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-4">
                <p className="text-sm text-slate-400 dark:text-slate-500">평가 비중</p>
                <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">
                  {context.gradeWeightPercent}%
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-4">
                <p className="text-sm text-slate-400 dark:text-slate-500">시험 범위</p>
                <input
                  value={scopeDraft}
                  onChange={(event) => setScopeDraft(event.target.value)}
                  onBlur={() => saveInputs(scopeDraft, hoursDraft)}
                  placeholder="예: 1~12장"
                  className="mt-1 w-full border-b border-slate-200 dark:border-slate-700 bg-transparent text-base font-bold text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                />
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-4">
                <p className="text-sm text-slate-400 dark:text-slate-500">예상 학습 시간</p>
                <div className="mt-1 flex items-baseline gap-1">
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={hoursDraft}
                    onChange={(event) => setHoursDraft(event.target.value)}
                    onBlur={() => saveInputs(scopeDraft, hoursDraft)}
                    placeholder="예: 18"
                    className="w-full min-w-0 border-b border-slate-200 dark:border-slate-700 bg-transparent text-base font-bold text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                  />
                  <span className="shrink-0 text-sm text-slate-400 dark:text-slate-500">시간</span>
                </div>
              </div>
            </div>
            {savingInputs && <p className="text-xs text-slate-400 dark:text-slate-500">저장 중...</p>}

            {!hasValidHours && (
              <p className="px-1 text-sm text-slate-400 dark:text-slate-500">
                예상 학습 시간을 입력하면, 시험일까지 하루에 얼마씩 공부하면 좋을지 계산해드려요.
              </p>
            )}

            {hasValidHours && (
              <div className="rounded-xl bg-sky-50 dark:bg-sky-500/10 p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
                  <SparkleIcon className="h-4 w-4" />
                  AI 계산 결과
                </p>

                {isLoadingPreview && (
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">계산 중...</p>
                )}

                {previewError && (
                  <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{previewError}</p>
                )}

                {!isLoadingPreview && preview && (
                  <>
                    <p className="mt-2 text-base font-bold text-slate-900 dark:text-slate-50">
                      하루 {formatMinutesKorean(preview.dailyMinutes)}씩, {preview.daysUntilExam}일 분산 학습
                      권장
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      예상 학습 {parsedHours}시간 ÷ 시험까지 {preview.daysUntilExam}일 = 하루 약{" "}
                      {formatMinutesKorean(Math.round((parsedHours * 60) / preview.daysUntilExam))} →
                      10분 단위로 반올림
                    </p>

                    {preview.placed.length > 0 ? (
                      <div className="mt-3 flex flex-col gap-1.5">
                        <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                          실제로 이렇게 나눠서 넣을게요 ({preview.placed.length}회)
                        </p>
                        {preview.placed.slice(0, 5).map((session, index) => (
                          <p
                            key={index}
                            className="text-xs text-slate-600 dark:text-slate-300"
                          >
                            {index + 1}차 · {weekdayLabel(session.startsAt)}요일{" "}
                            {toTimeRangeLabel(session.startsAt, session.endsAt)}
                          </p>
                        ))}
                        {preview.placed.length > 5 && (
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            외 {preview.placed.length - 5}회 더
                          </p>
                        )}
                        {preview.unplaced && (
                          <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                            일부는 빈 시간을 못 찾아서 다 못 넣었어요. 배치 후 직접 옮겨주세요.
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-amber-600 dark:text-amber-400">
                        빈 시간을 찾지 못했어요. 다른 일정을 먼저 정리해보세요.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {confirmError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                {confirmError}
              </div>
            )}
          </div>
        )}
      </div>

      {context && hasValidHours && preview && preview.placed.length > 0 && (
        <div className="px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isConfirming || isDone}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isConfirming ? "배치하는 중..." : "시간표에 배치하기"}
          </button>
        </div>
      )}
    </div>
  );
}
