"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, PencilIcon, CheckIcon, TrashIcon } from "@/components/ui/icons";
import { TimeSelect } from "@/components/ui/TimeSelect";
import { Spinner } from "@/components/ui/Spinner";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { DateEditableField } from "@/components/features/syllabus/DateEditableField";
import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";
import { createClient } from "@/lib/supabase/client";
import {
  loadAssignmentDetail,
  updateAssignmentById,
  moveAssignmentToCourse,
  loadCourseSummaries,
  setAssignmentCompleted,
  deleteAssignment,
  type AssignmentDetail,
  type SavedCourseSummary,
} from "@/lib/supabase/courses";
import { formatKoreanDateWithWeekday } from "@/lib/syllabus/formatCourse";

// `/assignments/[assignmentId]` — "과제 모아보기" 목록에서 과제 하나를 눌렀을 때. 과목 상세
// 화면과 같은 패턴으로, "수정하기"를 눌러야만 고칠 수 있고 "저장하기"를 눌러야만 저장된다.
const BACK_ROUTE = "/assignments";

export default function AssignmentDetailPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const router = useRouter();
  const { assignmentId } = use(params);

  const [assignment, setAssignment] = useState<AssignmentDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [courses, setCourses] = useState<SavedCourseSummary[] | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [draft, setDraft] = useState<AssignmentInput | null>(null);
  const [draftCourseId, setDraftCourseId] = useState("");
  const [isTogglingCompleted, setIsTogglingCompleted] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [result, courseResult] = await Promise.all([
          loadAssignmentDetail(supabase, assignmentId),
          loadCourseSummaries(supabase),
        ]);
        if (!cancelled) {
          if (!result) setLoadError("과제를 찾을 수 없어요.");
          else setAssignment(result);
          setCourses(courseResult);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "과제를 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  function startEditing() {
    if (!assignment) return;
    setDraft({ title: assignment.title, dueDate: assignment.dueDate, dueTime: assignment.dueTime });
    setDraftCourseId(assignment.courseId);
    setIsEditing(true);
  }

  async function handleSave() {
    if (!draft || !assignment) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await updateAssignmentById(supabase, assignmentId, draft);
      if (draftCourseId && draftCourseId !== assignment.courseId) {
        await moveAssignmentToCourse(supabase, { assignmentId, courseId: draftCourseId });
      }
      const newCourseName =
        draftCourseId !== assignment.courseId
          ? (courses ?? []).find((course) => course.id === draftCourseId)?.name ?? assignment.courseName
          : assignment.courseName;
      setAssignment((current) =>
        current ? { ...current, ...draft, courseId: draftCourseId, courseName: newCourseName } : current
      );
      setIsEditing(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
    } finally {
      setIsSaving(false);
    }
  }

  // 완료/완료 취소 — 완료면 홈 "다가오는 과제"와 과제 모아보기 목록에서 바로 빠진다
  // (upcomingAssignments.ts가 is_completed를 걸러낸다).
  async function handleToggleCompleted() {
    if (!assignment) return;
    setIsTogglingCompleted(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      const next = !assignment.isCompleted;
      await setAssignmentCompleted(supabase, assignmentId, next);
      setAssignment((current) => (current ? { ...current, isCompleted: next } : current));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "처리하지 못했어요.");
    } finally {
      setIsTogglingCompleted(false);
    }
  }

  async function handleDelete() {
    setIsDeleting(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await deleteAssignment(supabase, assignmentId);
      router.push(BACK_ROUTE);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "삭제하지 못했어요.");
      setIsDeleting(false);
    }
  }

  if (!loadError && assignment === null) {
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
          {assignment?.title ?? "과제 상세"}
        </h1>
        {assignment &&
          (isEditing ? (
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="flex shrink-0 items-center gap-1 text-sm font-bold text-sky-500 dark:text-sky-400 disabled:opacity-60"
            >
              <CheckIcon className="h-4 w-4" />
              {isSaving ? "저장 중..." : "저장하기"}
            </button>
          ) : (
            <button
              type="button"
              onClick={startEditing}
              className="flex shrink-0 items-center gap-1 text-sm font-semibold text-slate-500 dark:text-slate-400"
            >
              <PencilIcon className="h-4 w-4" />
              수정하기
            </button>
          ))}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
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

        {assignment && !isEditing && (
          <button
            type="button"
            onClick={handleToggleCompleted}
            disabled={isTogglingCompleted}
            className={
              assignment.isCompleted
                ? "mb-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 py-3 text-sm font-bold text-emerald-600 dark:text-emerald-400 disabled:opacity-60"
                : "mb-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
            }
          >
            <CheckIcon className="h-4 w-4" />
            {isTogglingCompleted
              ? "처리 중..."
              : assignment.isCompleted
                ? "완료됨 · 눌러서 취소"
                : "완료로 표시"}
          </button>
        )}

        {assignment && (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <span className="text-sm text-slate-400 dark:text-slate-500">과목</span>
              {isEditing && courses && courses.length > 0 ? (
                <select
                  value={draftCourseId}
                  onChange={(event) => setDraftCourseId(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-base font-bold text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                >
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                  {assignment.courseName}
                </p>
              )}
            </div>

            {isEditing ? (
              <EditableField
                label="과제 이름"
                value={draft?.title ?? ""}
                onChange={(next) => setDraft((current) => (current ? { ...current, title: next } : current))}
                alwaysEditing
              />
            ) : (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <span className="text-sm text-slate-400 dark:text-slate-500">과제 이름</span>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">{assignment.title}</p>
              </div>
            )}

            {isEditing ? (
              <DateEditableField
                label="마감일"
                value={draft?.dueDate ?? null}
                onChange={(next) =>
                  setDraft((current) =>
                    current ? { ...current, dueDate: next, dueTime: next ? current.dueTime : null } : current
                  )
                }
                alwaysEditing
              />
            ) : (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <span className="text-sm text-slate-400 dark:text-slate-500">마감일</span>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                  {formatKoreanDateWithWeekday(assignment.dueDate)}
                </p>
              </div>
            )}

            {isEditing
              ? draft?.dueDate && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <span className="text-sm text-slate-400 dark:text-slate-500">마감 시각</span>
                    <TimeSelect
                      value={draft.dueTime ?? "23:59"}
                      onChange={(next) => setDraft((current) => (current ? { ...current, dueTime: next } : current))}
                    />
                  </div>
                )
              : assignment.dueDate && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <span className="text-sm text-slate-400 dark:text-slate-500">마감 시각</span>
                    <span className="text-base font-bold text-slate-900 dark:text-slate-50">
                      {assignment.dueTime ?? "23:59"}
                    </span>
                  </div>
                )}

            <div className="mt-4 rounded-xl border border-rose-200 dark:border-rose-500/30 p-4">
              {!confirmingDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="flex w-full items-center justify-center gap-1.5 text-sm font-bold text-rose-600 dark:text-rose-400"
                >
                  <TrashIcon className="h-4 w-4" />
                  과제 삭제
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-rose-600 dark:text-rose-400">
                    정말 삭제할까요? 이 과제로 배치된 공부 일정도 함께 삭제돼요.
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
