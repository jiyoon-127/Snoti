"use client";

import { useState, type ReactNode } from "react";
import { CheckIcon, PencilIcon } from "@/components/ui/icons";
import { formatKoreanDateWithWeekday } from "@/lib/syllabus/formatCourse";

// EditableField와 달리 실제 ISO 날짜(YYYY-MM-DD)를 값으로 다룬다 — 자유 텍스트로 날짜를
// 고치면 화면엔 반영돼도 저장용 ISO 값은 그대로 null로 남는 문제(과제 #실라버스 분석)를 피하기 위함.
export function DateEditableField({
  label,
  badgeLabel,
  value,
  onChange,
  highlighted = false,
  alwaysEditing = false,
  noneHint,
  trailing,
}: {
  label: string;
  badgeLabel?: string;
  value: string | null;
  onChange: (nextIso: string | null) => void;
  highlighted?: boolean;
  // EditableField와 같은 목적 — 연필→체크 없이 처음부터 날짜 선택기를 보여준다.
  alwaysEditing?: boolean;
  // "없음"을 선택했을 때만 아래에 보여줄 안내 문구 (예: 시험 대신 대체 과제가 있는 경우 안내).
  noneHint?: string;
  // alwaysEditing일 때 날짜 입력 옆(같은 상자 안)에 붙일 입력 — 예: 과제 마감 시각.
  trailing?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");

  function commit() {
    onChange(draft.trim() === "" ? null : draft);
    setEditing(false);
  }

  function startEditing() {
    setDraft(value ?? "");
    setEditing(true);
  }

  const containerClassName = highlighted
    ? "rounded-xl border border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4"
    : "rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4";
  const labelClassName = highlighted
    ? "text-sm text-amber-600 dark:text-amber-400"
    : "text-sm text-slate-400 dark:text-slate-500";

  const noneButtonClassName = (isNone: boolean) =>
    isNone
      ? "shrink-0 rounded-lg bg-sky-500 px-3 py-1.5 text-sm font-bold text-white"
      : "shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm font-semibold text-slate-500 dark:text-slate-400";

  if (alwaysEditing) {
    return (
      <div className={containerClassName}>
        <span className={labelClassName}>
          {label}
          {badgeLabel ? ` · ${badgeLabel}` : ""}
        </span>
        <div className="mt-1 flex items-center gap-2">
          <input
            type="date"
            value={value ?? ""}
            onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
            className="min-w-0 flex-1 border-b border-sky-300 dark:border-sky-500/40 bg-transparent text-base font-bold text-slate-900 dark:text-slate-50 outline-none"
          />
          {trailing}
          <button
            type="button"
            onClick={() => onChange(null)}
            className={noneButtonClassName(value === null)}
          >
            없음
          </button>
        </div>
        {value === null && noneHint && (
          <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">{noneHint}</p>
        )}
      </div>
    );
  }

  return (
    <div className={containerClassName}>
      <div className="flex items-center justify-between">
        <span className={labelClassName}>
          {label}
          {badgeLabel ? ` · ${badgeLabel}` : ""}
        </span>
        <button
          type="button"
          onClick={() => (editing ? commit() : startEditing())}
          className={highlighted ? "text-amber-500" : "text-sky-500 dark:text-sky-400"}
          aria-label={editing ? `${label} 저장` : `${label} 수정`}
        >
          {editing ? (
            <CheckIcon className="h-4 w-4" />
          ) : (
            <PencilIcon className="h-4 w-4" />
          )}
        </button>
      </div>
      {editing ? (
        <>
          <div className="mt-1 flex items-center gap-2">
            <input
              type="date"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              autoFocus
              // 저장 전엔 흐릿하게 — 체크를 눌러야 진해지면서 "저장됐다"는 게 바로 보인다.
              className="min-w-0 flex-1 border-b border-sky-300 dark:border-sky-500/40 bg-transparent text-base font-bold text-slate-400 dark:text-slate-500 outline-none"
            />
            <button
              type="button"
              onClick={() => setDraft("")}
              className={noneButtonClassName(draft === "")}
            >
              없음
            </button>
          </div>
          {draft === "" && noneHint && (
            <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">{noneHint}</p>
          )}
        </>
      ) : (
        <>
          <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
            {formatKoreanDateWithWeekday(value)}
          </p>
          {value === null && noneHint && (
            <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">{noneHint}</p>
          )}
        </>
      )}
    </div>
  );
}
