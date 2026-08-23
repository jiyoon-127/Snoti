"use client";

import { useState } from "react";
import { CheckIcon, PencilIcon } from "@/components/ui/icons";

export function EditableField({
  label,
  badgeLabel,
  value,
  onChange,
  highlighted = false,
}: {
  label: string;
  badgeLabel?: string;
  value: string;
  onChange: (next: string) => void;
  highlighted?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  function commit() {
    onChange(draft.trim() || value);
    setEditing(false);
  }

  return (
    <div
      className={
        highlighted
          ? "rounded-2xl border border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4"
          : "rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
      }
    >
      <div className="flex items-center justify-between">
        <span
          className={
            highlighted ? "text-sm text-amber-600 dark:text-amber-400" : "text-sm text-slate-400 dark:text-slate-500"
          }
        >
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
          className="mt-1 w-full border-b border-sky-300 dark:border-sky-500/40 bg-transparent text-lg font-bold text-slate-900 dark:text-slate-50 outline-none"
        />
      ) : (
        <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-50">{value}</p>
      )}
    </div>
  );
}
