"use client";

import { useState } from "react";
import { CheckIcon, PencilIcon, XIcon } from "@/components/ui/icons";
import { formatKoreanDateWithWeekday } from "@/lib/syllabus/formatCourse";

// id가 있으면 DB에 이미 있는 과제(수정 대상), 없으면 이 화면에서 새로 추가한 과제(삽입 대상)다.
// replaceCourseAssignments가 이 값으로 "지우고 다시 넣기" 대신 진짜 수정/삽입/삭제를 구분한다.
export type AssignmentInput = { id?: string; title: string; dueDate: string | null; dueTime: string | null };

const TIME_STEP_SECONDS = 5 * 60; // <input type="time">의 분 단위를 5분 간격으로 제한한다.

function createEmptyAssignment(): AssignmentInput {
  return { title: "", dueDate: null, dueTime: null };
}

// 강의계획서 없이 과제를 하나씩 직접 추가/삭제하는 칸 — ClassMeetingsField와 같은 구조.
// 보통 처음엔 과제 몇 개 이름만 알고 마감일은 모르는 경우가 많아서 마감일·시각은 둘 다 선택 입력이다.
// 시각은 날짜가 있어야 의미가 있으므로, 날짜를 지우면 시각도 같이 지운다.
export function AssignmentsField({
  assignments,
  onChange,
  alwaysEditing = false,
}: {
  assignments: AssignmentInput[];
  onChange: (next: AssignmentInput[]) => void;
  // EditableField/ClassMeetingsField와 같은 목적 — 연필→체크 없이 처음부터 편집 폼을 보여주고,
  // 바꿀 때마다 바로 onChange한다 (직접 입력 화면용).
  alwaysEditing?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<AssignmentInput[]>(assignments);

  function commit() {
    onChange(draft);
    setEditing(false);
  }

  function startEditing() {
    setDraft(assignments);
    setEditing(true);
  }

  function updateAssignment(index: number, patch: Partial<AssignmentInput>) {
    if (alwaysEditing) {
      onChange(assignments.map((item, i) => (i === index ? { ...item, ...patch } : item)));
      return;
    }
    setDraft((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function handleDueDateChange(index: number, value: string) {
    const nextDate = value === "" ? null : value;
    // 날짜를 지우면 시각만 남는 건 의미가 없으니 같이 지운다.
    updateAssignment(index, nextDate ? { dueDate: nextDate } : { dueDate: null, dueTime: null });
  }

  function removeAssignment(index: number) {
    if (alwaysEditing) {
      onChange(assignments.filter((_, i) => i !== index));
      return;
    }
    setDraft((current) => current.filter((_, i) => i !== index));
  }

  function addAssignment() {
    if (alwaysEditing) {
      onChange([...assignments, createEmptyAssignment()]);
      return;
    }
    setDraft((current) => [...current, createEmptyAssignment()]);
  }

  const isEditingView = alwaysEditing || editing;
  const visibleAssignments = isEditingView && !alwaysEditing ? draft : assignments;

  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm text-slate-400 dark:text-slate-500">과제</span>
        {!alwaysEditing && (
          <button
            type="button"
            onClick={() => (editing ? commit() : startEditing())}
            className="text-sky-500 dark:text-sky-400"
            aria-label={editing ? "과제 저장" : "과제 수정"}
          >
            {editing ? <CheckIcon className="h-4 w-4" /> : <PencilIcon className="h-4 w-4" />}
          </button>
        )}
      </div>

      {!isEditingView && visibleAssignments.length === 0 && (
        <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">등록된 과제가 없어요</p>
      )}

      <div className="mt-3 flex flex-col gap-2">
        {visibleAssignments.map((assignment, index) => (
          <div key={index} className="rounded-lg bg-white dark:bg-slate-900 p-3 shadow-sm">
            {isEditingView ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <input
                    value={assignment.title}
                    onChange={(event) => updateAssignment(index, { title: event.target.value })}
                    placeholder="과제 이름"
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={() => removeAssignment(index)}
                    aria-label="이 과제 삭제"
                    className="shrink-0 text-slate-300 dark:text-slate-600"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={assignment.dueDate ?? ""}
                    onChange={(event) => handleDueDateChange(index, event.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                  />
                  <input
                    type="time"
                    step={TIME_STEP_SECONDS}
                    value={assignment.dueTime ?? ""}
                    disabled={!assignment.dueDate}
                    onChange={(event) =>
                      updateAssignment(index, { dueTime: event.target.value === "" ? null : event.target.value })
                    }
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400 disabled:opacity-40"
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {assignment.title || "(이름 없음)"}
                </span>
                <span className="shrink-0 text-xs text-slate-400 dark:text-slate-500">
                  {assignment.dueDate
                    ? `${formatKoreanDateWithWeekday(assignment.dueDate)}${assignment.dueTime ? ` ${assignment.dueTime}` : ""}`
                    : "마감일 미정"}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>

      {isEditingView && (
        <button
          type="button"
          onClick={addAssignment}
          className="mt-2 w-full rounded-lg border border-dashed border-slate-200 dark:border-slate-700 py-2 text-sm text-slate-400 dark:text-slate-500"
        >
          + 과제 추가
        </button>
      )}
    </div>
  );
}
