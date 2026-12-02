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
import { logRebalanceChoice } from "@/lib/supabase/pilotEvents";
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
import {
  loadAssignmentStudyBlocks,
  upcomingUnstartedBlocks,
  deleteUpcomingAssignmentStudyBlocks,
  blocksAfterDeadline,
  assignmentDeadlineAt,
  moveAssignmentBlocksBeforeDeadline,
  removeAllPlannedStudyForAssignment,
  setAssignmentSkipStudyPlacement,
  type AssignmentStudyBlock,
} from "@/lib/supabase/assignmentPlacement";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { toDateLabel, toTimeRangeLabel } from "@/lib/scheduling/format";

// `/assignments/[assignmentId]` — "과제 모아보기" 목록에서 과제 하나를 눌렀을 때. 과목 상세
// 화면과 같은 패턴으로, "수정하기"를 눌러야만 고칠 수 있고 "저장하기"를 눌러야만 저장된다.
const BACK_ROUTE = "/assignments";

export default function AssignmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const router = useRouter();
  const { assignmentId } = use(params);
  // 학기 → 과목 화면에서 과제를 눌러 들어왔으면(?from=/semester/course/…) 뒤로 갈 때 그 과목으로 돌아간다.
  // 다른 곳으로는 보내지 않게 과목 화면 주소일 때만 따른다.
  const from = use(searchParams).from;
  const backRoute = typeof from === "string" && /^\/semester\/course\/[\w-]+$/.test(from) ? from : BACK_ROUTE;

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
  // 이 과제에 잡혀 있는 공부 일정 — "공부 시간 잡기"로 나중에 추가할 수 있다.
  const [studyBlocks, setStudyBlocks] = useState<AssignmentStudyBlock[] | null>(null);
  // 완료로 표시했는데 아직 안 한 앞으로의 공부가 남아 있으면 "같이 지울까요?"라고 한 번 묻는다.
  const [leftoverCount, setLeftoverCount] = useState(0);
  const [isDeletingLeftover, setIsDeletingLeftover] = useState(false);
  // "공부 시간 모두 빼기 / 안 잡기"(0055)
  const [isConfirmingRemoveStudy, setIsConfirmingRemoveStudy] = useState(false);
  const [isRemovingStudy, setIsRemovingStudy] = useState(false);
  // 마감을 앞당겼는데 새 마감보다 늦은 공부 일정이 있으면 "마감 전으로 옮길까요?"라고 묻는다.
  const [lateCount, setLateCount] = useState(0);
  const [isMovingLate, setIsMovingLate] = useState(false);
  const [moveResult, setMoveResult] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [result, courseResult] = await Promise.all([
          loadAssignmentDetail(supabase, assignmentId),
          loadCourseSummaries(supabase),
        ]);
        loadAssignmentStudyBlocks(supabase, assignmentId)
          .then((blocks) => {
            if (!cancelled) setStudyBlocks(blocks);
          })
          .catch(() => {});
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
      setMoveResult(null);
      setLateCount(
        draft.dueDate
          ? blocksAfterDeadline(
              studyBlocks ?? [],
              assignmentDeadlineAt(draft.dueDate, draft.dueTime),
              new Date().toISOString()
            ).length
          : 0
      );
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
      setLeftoverCount(next ? upcomingUnstartedBlocks(studyBlocks ?? [], new Date().toISOString()).length : 0);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "처리하지 못했어요.");
    } finally {
      setIsTogglingCompleted(false);
    }
  }

  async function handleMoveLate() {
    setIsMovingLate(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      const { movedCount, leftCount } = await moveAssignmentBlocksBeforeDeadline(supabase, assignmentId);
      await logRebalanceChoice(supabase, "deadline_change", "moved", movedCount);
      setStudyBlocks(await loadAssignmentStudyBlocks(supabase, assignmentId));
      setLateCount(0);
      setMoveResult(
        leftCount > 0
          ? `${movedCount}개를 옮겼어요. ${leftCount}개는 마감 전에 빈 시간이 없어 그대로 뒀어요.`
          : `${movedCount}개를 마감 전으로 옮겼어요.`
      );
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "공부 일정을 옮기지 못했어요.");
    } finally {
      setIsMovingLate(false);
    }
  }

  async function handleDeleteLeftover() {
    setIsDeletingLeftover(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await deleteUpcomingAssignmentStudyBlocks(supabase, assignmentId);
      setStudyBlocks(await loadAssignmentStudyBlocks(supabase, assignmentId));
      setLeftoverCount(0);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "공부 일정을 지우지 못했어요.");
    } finally {
      setIsDeletingLeftover(false);
    }
  }

  // 아직 표시 안 한 공부 일정을 모두 지우고, 학기 공부 계획이 다시 채우지 않게 표시한다. 공부가 하나도 없으면 표시만 한다.
  async function handleRemoveStudy() {
    setIsConfirmingRemoveStudy(false);
    setIsRemovingStudy(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await removeAllPlannedStudyForAssignment(supabase, assignmentId);
      setStudyBlocks(await loadAssignmentStudyBlocks(supabase, assignmentId));
      setAssignment((current) => (current ? { ...current, skipStudyPlacement: true } : current));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "공부 일정을 빼지 못했어요.");
    } finally {
      setIsRemovingStudy(false);
    }
  }

  // "공부 시간을 잡지 않는 과제"였다가 다시 자동 계획에 맡기고 싶을 때 — 표시만 푼다.
  async function handleAllowStudy() {
    setSaveError(null);
    try {
      await setAssignmentSkipStudyPlacement(createClient(), assignmentId, false);
      setAssignment((current) => (current ? { ...current, skipStudyPlacement: false } : current));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "바꾸지 못했어요.");
    }
  }

  async function handleDelete() {
    setIsDeleting(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await deleteAssignment(supabase, assignmentId);
      router.push(backRoute);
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
          onClick={() => router.push(backRoute)}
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

        {!isEditing && lateCount > 0 && (
          <div className="mb-3 rounded-xl bg-amber-50 p-4 dark:bg-amber-500/10">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
              공부 일정 {lateCount}개가 새 마감보다 늦어요. 마감 전으로 옮길까요?
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  void logRebalanceChoice(createClient(), "deadline_change", "kept", lateCount);
                  setLateCount(0);
                }}
                disabled={isMovingLate}
                className="flex-1 rounded-lg bg-white py-2 text-sm font-bold text-slate-500 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-300"
              >
                그대로 두기
              </button>
              <button
                type="button"
                onClick={handleMoveLate}
                disabled={isMovingLate}
                className="flex-1 rounded-lg bg-amber-500 py-2 text-sm font-bold text-white disabled:opacity-60"
              >
                {isMovingLate ? "옮기는 중..." : "마감 전으로 옮기기"}
              </button>
            </div>
          </div>
        )}
        {moveResult && (
          <div className="mb-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
            {moveResult}
          </div>
        )}

        {assignment?.isCompleted && leftoverCount > 0 && (
          <div className="mb-3 rounded-xl bg-amber-50 p-4 dark:bg-amber-500/10">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
              이 과제로 잡아둔 남은 공부 일정 {leftoverCount}개도 지울까요?
            </p>
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
              이미 한 공부 기록은 그대로 남아요. 지우면 그 시간에 알림도 오지 않아요.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setLeftoverCount(0)}
                disabled={isDeletingLeftover}
                className="flex-1 rounded-lg bg-white py-2 text-sm font-bold text-slate-500 disabled:opacity-60 dark:bg-slate-800 dark:text-slate-300"
              >
                그대로 두기
              </button>
              <button
                type="button"
                onClick={handleDeleteLeftover}
                disabled={isDeletingLeftover}
                className="flex-1 rounded-lg bg-amber-500 py-2 text-sm font-bold text-white disabled:opacity-60"
              >
                {isDeletingLeftover ? "지우는 중..." : "지우기"}
              </button>
            </div>
          </div>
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

            {!isEditing && !assignment.isCompleted && studyBlocks && (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <span className="text-sm text-slate-400 dark:text-slate-500">이 과제에 잡힌 공부</span>
                {studyBlocks.length === 0 ? (
                  <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                    {assignment.skipStudyPlacement ? "공부 시간을 잡지 않는 과제예요" : "아직 없어요"}
                  </p>
                ) : (
                  <ul className="mt-1 flex flex-col gap-1">
                    {studyBlocks.map((block) => (
                      <li
                        key={block.id}
                        className={
                          block.status === "completed"
                            ? "text-sm text-slate-400 line-through dark:text-slate-500"
                            : "text-sm font-semibold text-slate-700 dark:text-slate-200"
                        }
                      >
                        {toDateLabel(block.startsAt)} {toTimeRangeLabel(block.startsAt, block.endsAt)}
                      </li>
                    ))}
                  </ul>
                )}
                {assignment.skipStudyPlacement && studyBlocks.length > 0 && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">공부 시간을 잡지 않는 과제예요 (지난 기록만 남아 있어요)</p>
                )}
                <button
                  type="button"
                  onClick={() => router.push(`/assignments/${assignmentId}/place`)}
                  className="mt-3 w-full rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
                >
                  {studyBlocks.length === 0 || assignment.skipStudyPlacement ? "공부 시간 잡기" : "공부 시간 더 잡기"}
                </button>
                {/* 공부 시간을 아예 안 잡고 싶을 때(0055) — 자동 계획도 다시 채우지 않는다. */}
                {assignment.skipStudyPlacement ? (
                  <button
                    type="button"
                    onClick={handleAllowStudy}
                    className="mt-2 w-full text-center text-xs font-semibold text-slate-500 underline dark:text-slate-400"
                  >
                    자동으로 공부 시간 잡기 다시 켜기
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      studyBlocks.filter((block) => block.status === "scheduled").length > 0 ? setIsConfirmingRemoveStudy(true) : handleRemoveStudy()
                    }
                    disabled={isRemovingStudy}
                    className="mt-2 w-full text-center text-xs font-semibold text-slate-500 underline disabled:opacity-60 dark:text-slate-400"
                  >
                    {isRemovingStudy
                      ? "빼는 중..."
                      : studyBlocks.filter((block) => block.status === "scheduled").length > 0
                        ? "공부 시간 모두 빼기"
                        : "공부 시간 안 잡기"}
                  </button>
                )}
              </div>
            )}

            {isConfirmingRemoveStudy && (
              <ConfirmDialog
                title="공부 시간을 모두 뺄까요?"
                message={"아직 하지 않은 공부 일정이 모두 지워지고, 자동으로 다시 잡지도 않아요.\n이미 한 공부 기록은 그대로 남아요."}
                confirmLabel="모두 빼기"
                cancelLabel="아니요"
                onConfirm={handleRemoveStudy}
                onCancel={() => setIsConfirmingRemoveStudy(false)}
              />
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
