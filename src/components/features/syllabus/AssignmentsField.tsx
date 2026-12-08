"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckIcon, PencilIcon, XIcon, ChevronRightIcon } from "@/components/ui/icons";
import { TimeSelect } from "@/components/ui/TimeSelect";
import { formatKoreanDateWithWeekday } from "@/lib/syllabus/formatCourse";
import { isOutsideSemester } from "@/lib/syllabus/review";

// id가 있으면 DB에 이미 있는 과제(수정 대상), 없으면 이 화면에서 새로 추가한 과제(삽입 대상)다.
// replaceCourseAssignments가 이 값으로 "지우고 다시 넣기" 대신 진짜 수정/삽입/삭제를 구분한다.
export type AssignmentInput = { id?: string; title: string; dueDate: string | null; dueTime: string | null };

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
  showToggle = true,
  backTo,
  semester,
}: {
  assignments: AssignmentInput[];
  onChange: (next: AssignmentInput[]) => void;
  // EditableField/ClassMeetingsField와 같은 목적 — 연필→체크 없이 처음부터 편집 폼을 보여주고,
  // 바꿀 때마다 바로 onChange한다 (직접 입력 화면용).
  alwaysEditing?: boolean;
  // false면 이 칸 자체의 연필/체크 버튼을 안 보여준다 — 바깥(페이지 전체)의 "수정하기/저장하기"
  // 토글이 alwaysEditing 값을 직접 넘겨줘서 편집 가능 여부를 정할 때 쓴다.
  showToggle?: boolean;
  // 과제를 눌러 과제 화면으로 갔다가 뒤로 올 때 돌아올 주소(과목 화면).
  backTo?: string;
  // 넘기면 학기 기간 밖 마감일 아래에 주황색 안내를 띄운다(강의계획서 검토 화면).
  semester?: { startDate: string; endDate: string };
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
        {!alwaysEditing && showToggle && (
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
                  {assignment.dueDate && (
                    <TimeSelect
                      value={assignment.dueTime ?? "23:59"}
                      onChange={(next) => updateAssignment(index, { dueTime: next })}
                    />
                  )}
                </div>
                {isOutsideSemester(assignment.dueDate, semester) && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    학기 기간 밖 날짜예요. 맞는지 확인해 주세요.
                  </p>
                )}
              </div>
            ) : (
              (() => {
                const row = (
                  <>
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {assignment.title || "(이름 없음)"}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
                      {assignment.dueDate
                        ? `${formatKoreanDateWithWeekday(assignment.dueDate)}${assignment.dueTime ? ` ${assignment.dueTime}` : ""}`
                        : "마감일 미정"}
                      {assignment.id && <ChevronRightIcon className="h-4 w-4 text-slate-300 dark:text-slate-600" />}
                    </span>
                  </>
                );
                // 저장된 과제(과목 화면)는 누르면 과제 화면으로 — 거기서 이름·마감·완료·공부 시간을 고친다.
                // 아직 저장 전인 과제(강의계획서 검토 등)는 id가 없어 그대로 둔다.
                return assignment.id ? (
                  <Link
                    href={`/assignments/${assignment.id}${backTo ? `?from=${encodeURIComponent(backTo)}` : ""}`}
                    className="flex items-center justify-between gap-3"
                  >
                    {row}
                  </Link>
                ) : (
                  <div className="flex items-center justify-between gap-3">{row}</div>
                );
              })()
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
