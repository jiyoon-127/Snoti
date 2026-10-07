"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { ClassMeetingsField, lastMeetingDurationMinutes } from "@/components/features/syllabus/ClassMeetingsField";
import { ChevronLeftIcon, TrashIcon, PencilIcon, CheckIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import {
  loadRoutineDetail,
  updateRoutineName,
  replaceRoutineMeetings,
  deleteRoutine,
  type RoutineDetail,
} from "@/lib/supabase/routines";
import { loadSemester, type SemesterInput } from "@/lib/supabase/semesters";
import { regenerateRoutineBlocksForRoutine } from "@/lib/supabase/scheduleBlocks";
import { loadProfile, updatePreferredClassDurationMinutes } from "@/lib/supabase/profile";
import type { ClassMeeting } from "@/components/features/syllabus/course";

// `/semester/routine/[routineId]` — 정기 일정 상세: 학기 화면에서 정기 일정 카드를 누르면 들어온다.
// 구조는 과목 상세 화면(course/[courseId])과 같다 — 이름은 "수정하기/저장하기"로 한 번에 묶고,
// 수업 시간은 alwaysEditing이라 바로바로 저장된다.
const BACK_ROUTE = "/semester";

export default function RoutineDetailPage({
  params,
}: {
  params: Promise<{ routineId: string }>;
}) {
  const router = useRouter();
  const { routineId } = use(params);
  const [routine, setRoutine] = useState<RoutineDetail | null>(null);
  const [semester, setSemester] = useState<SemesterInput | null>(null);
  const [classDurationMinutes, setClassDurationMinutes] = useState(75);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [isSavingName, setIsSavingName] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [result, semesterResult, profileResult] = await Promise.all([
          loadRoutineDetail(supabase, routineId),
          loadSemester(supabase),
          loadProfile(supabase).catch(() => null),
        ]);
        if (!cancelled) {
          if (!result) {
            setLoadError("정기 일정을 찾을 수 없어요.");
          } else {
            setRoutine(result);
          }
          setSemester(semesterResult);
          if (profileResult) setClassDurationMinutes(profileResult.preferredClassDurationMinutes);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "정기 일정을 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [routineId]);

  function startEditingName() {
    if (!routine) return;
    setDraftName(routine.name);
    setIsEditingName(true);
  }

  async function handleSaveName() {
    if (!routine) return;
    setIsSavingName(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await updateRoutineName(supabase, routineId, draftName);
      setRoutine((current) => (current ? { ...current, name: draftName } : current));
      setIsEditingName(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
    } finally {
      setIsSavingName(false);
    }
  }

  function handleMeetingsChange(next: ClassMeeting[]) {
    setRoutine((current) => (current ? { ...current, meetings: next } : current));
    (async () => {
      setSaveError(null);
      try {
        const supabase = createClient();
        if (semester) {
          await regenerateRoutineBlocksForRoutine(supabase, {
            routineId,
            routineName: routine?.name ?? draftName,
            meetings: next,
            semester,
          });
        } else {
          await replaceRoutineMeetings(supabase, routineId, next);
        }
        const learnedDuration = lastMeetingDurationMinutes(next);
        if (learnedDuration) {
          updatePreferredClassDurationMinutes(supabase, learnedDuration).catch(() => {});
        }
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
      }
    })();
  }

  async function handleDelete() {
    setIsDeleting(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await deleteRoutine(supabase, routineId);
      router.push(BACK_ROUTE);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "삭제하지 못했어요.");
      setIsDeleting(false);
    }
  }

  if (!loadError && routine === null) {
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
        <h1 className="flex-1 text-xl font-bold text-slate-900 dark:text-slate-50">
          {routine?.name ?? "정기 일정 상세"}
        </h1>
        {routine &&
          (isEditingName ? (
            <button
              type="button"
              onClick={handleSaveName}
              disabled={isSavingName}
              className="flex shrink-0 items-center gap-1 text-sm font-bold text-sky-500 dark:text-sky-400 disabled:opacity-60"
            >
              <CheckIcon className="h-4 w-4" />
              {isSavingName ? "저장 중..." : "저장하기"}
            </button>
          ) : (
            <button
              type="button"
              onClick={startEditingName}
              className="flex shrink-0 items-center gap-1 text-sm font-semibold text-slate-500 dark:text-slate-400"
            >
              <PencilIcon className="h-4 w-4" />
              수정하기
            </button>
          ))}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {saveError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}

        {routine && (
          <div className="flex flex-col gap-3">
            {isEditingName ? (
              <EditableField label="이름" value={draftName} onChange={setDraftName} alwaysEditing />
            ) : (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <span className="text-sm text-slate-400 dark:text-slate-500">이름</span>
                <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-50">{routine.name}</p>
              </div>
            )}

            <ClassMeetingsField
              meetings={routine.meetings}
              onChange={handleMeetingsChange}
              alwaysEditing
              defaultDurationMinutes={classDurationMinutes}
              label="시간"
            />

            <div className="mt-4 rounded-xl border border-rose-200 dark:border-rose-500/30 p-4">
              {!confirmingDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="flex w-full items-center justify-center gap-1.5 text-sm font-bold text-rose-600 dark:text-rose-400"
                >
                  <TrashIcon className="h-4 w-4" />
                  정기 일정 삭제
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-rose-600 dark:text-rose-400">
                    정말 삭제할까요? 캘린더에 이미 배치된 이 일정도 함께 삭제돼요.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      disabled={isDeleting}
                      className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 py-2.5 text-sm font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={isDeleting}
                      className="flex-1 rounded-xl bg-rose-500 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {isDeleting ? "삭제 중..." : "삭제하기"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
