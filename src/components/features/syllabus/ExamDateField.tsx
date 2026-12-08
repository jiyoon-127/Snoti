"use client";

import { DateEditableField } from "@/components/features/syllabus/DateEditableField";
import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";
import { isOutsideSemester } from "@/lib/syllabus/review";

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
  semester,
}: {
  label: string;
  examDateIso: string | null;
  assignments: AssignmentInput[];
  substituteTitle: string;
  onChangeExamDate: (next: string | null) => void;
  onChangeAssignments: (next: AssignmentInput[]) => void;
  alwaysEditing?: boolean;
  // 넘기면 학기 기간 밖 날짜에 주황색 "학기 기간 밖" 표시를 한다(강의계획서 검토 화면).
  semester?: { startDate: string; endDate: string };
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

  const value = isSubstitute ? substituteAssignment.dueDate : examDateIso;
  const outside = isOutsideSemester(value, semester);
  const badges = [isSubstitute ? "과제로 대체됨" : null, outside ? "학기 기간 밖" : null].filter(Boolean);

  return (
    <div className="flex flex-col gap-2">
      <DateEditableField
        label={label}
        badgeLabel={badges.length > 0 ? badges.join(" · ") : undefined}
        highlighted={outside}
        value={value}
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
