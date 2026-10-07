"use client";

import { useState } from "react";
import { CheckIcon, PencilIcon } from "@/components/ui/icons";

export function EditableField({
  label,
  badgeLabel,
  value,
  onChange,
  highlighted = false,
  alwaysEditing = false,
}: {
  label: string;
  badgeLabel?: string;
  value: string;
  onChange: (next: string) => void;
  highlighted?: boolean;
  // true면 연필→체크 두 단계 없이 처음부터 입력창을 보여주고 매 입력마다 바로 onChange한다.
  // (강의계획서 검수 화면처럼 "이미 채워진 값을 가끔 고치는" 곳이 아니라, 직접 입력 화면처럼
  // "원래 비어 있고 지금 바로 채워야 하는" 곳에서 체크를 안 눌러 입력이 그냥 사라지는 걸 막는다)
  alwaysEditing?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  function commit() {
    onChange(draft.trim() || value);
    setEditing(false);
  }

  const containerClassName = highlighted
    ? "rounded-xl border border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4"
    : "rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4";
  const labelClassName = highlighted
    ? "text-sm text-amber-600 dark:text-amber-400"
    : "text-sm text-slate-400 dark:text-slate-500";

  if (alwaysEditing) {
    return (
      <div className={containerClassName}>
        <span className={labelClassName}>
          {label}
          {badgeLabel ? ` · ${badgeLabel}` : ""}
        </span>
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="mt-1 w-full border-b border-sky-300 dark:border-sky-500/40 bg-transparent text-base font-bold text-slate-900 dark:text-slate-50 outline-none"
        />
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
          onClick={() => (editing ? commit() : setEditing(true))}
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
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
          autoFocus
          // 저장 전엔 일부러 흐릿하게 보여준다 — 체크 버튼이 작아서 안 누르고 넘어가는 실수가
          // 잦았는데, "글자가 흐리다 = 아직 저장 안 됐다"가 바로 보이면 체크를 누르게 된다.
          className="mt-1 w-full border-b border-sky-300 dark:border-sky-500/40 bg-transparent text-base font-bold text-slate-400 dark:text-slate-500 outline-none"
        />
      ) : (
        <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">{value}</p>
      )}
    </div>
  );
}
