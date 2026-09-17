"use client";

import { DateEditableField } from "@/components/features/syllabus/DateEditableField";
import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";

// 시험 날짜칸에서 "시험 대신 과제로 대체" 체크박스를 켜면, 입력한 날짜를 시험 날짜가 아니라
// 같은 이름(substituteTitle)의 과제 마감일로 취급한다 — 과제 목록에 그 이름의 항목이 있는지로
// 지금 대체 모드인지를 판단해서, 따로 상태를 안 만들고 기존 데이터에서 그대로 유도한다.
export function ExamDateField({
  label,
  examDateIso,
  assignments,
  substituteTitle,
  onChangeExamDate,
  onChangeAssignments,
  alwaysEditing = false,
}: {
  label: string;
  examDateIso: string | null;
  assignments: AssignmentInput[];
  substituteTitle: string;
  onChangeExamDate: (next: string | null) => void;
  onChangeAssignments: (next: AssignmentInput[]) => void;
  alwaysEditing?: boolean;
}) {
  const substituteAssignment = assignments.find((item) => item.title === substituteTitle) ?? null;
  const isSubstitute = substituteAssignment !== null;

  function handleToggleSubstitute() {
    if (isSubstitute) {
      onChangeAssignments(assignments.filter((item) => item.title !== substituteTitle));
      return;
    }
    // 체크하는 순간 시험 날짜에 이미 입력해둔 값이 있으면 그대로 과제 마감일로 넘겨준다.
    onChangeAssignments([...assignments, { title: substituteTitle, dueDate: examDateIso, dueTime: null }]);
    onChangeExamDate(null);
  }

  function handleDateChange(next: string | null) {
    if (isSubstitute) {
      onChangeAssignments(
        assignments.map((item) => (item.title === substituteTitle ? { ...item, dueDate: next } : item))
      );
      return;
    }
    onChangeExamDate(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <DateEditableField
        label={label}
        badgeLabel={isSubstitute ? "과제로 대체됨" : undefined}
        value={isSubstitute ? substituteAssignment.dueDate : examDateIso}
        onChange={handleDateChange}
        alwaysEditing={alwaysEditing}
      />
      <label className="flex items-center gap-2 px-1 text-xs text-slate-500 dark:text-slate-400">
        <input
          type="checkbox"
          checked={isSubstitute}
          onChange={handleToggleSubstitute}
          className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-sky-500"
        />
        시험 대신 과제로 대체 (입력한 날짜가 과제 마감일로 들어가요)
      </label>
    </div>
  );
}
