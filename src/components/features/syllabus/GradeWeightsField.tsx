"use client";

import { useState } from "react";
import { CheckIcon, PencilIcon, MinusIcon, PlusIcon } from "@/components/ui/icons";

function clampWeight(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export type GradeWeights = { midterm: number; final: number; assignment: number; other: number };

export function GradeWeightsField({
  weights,
  onChange,
  needsReview = false,
  alwaysEditing = false,
  showToggle = true,
}: {
  weights: GradeWeights;
  onChange: (next: GradeWeights) => void;
  needsReview?: boolean;
  // EditableField와 같은 목적 — 연필→체크 없이 처음부터 입력 칸을 보여주고, 바꿀 때마다 바로 onChange한다.
  // 100% 초과 여부는 저장을 막지 않고 경고 문구로만 보여준다(따로 누를 "저장" 버튼이 없어서).
  alwaysEditing?: boolean;
  // false면 이 칸 자체의 연필/체크 버튼을 안 보여준다 — 바깥(페이지 전체)의 "수정하기/저장하기"
  // 토글이 alwaysEditing 값을 직접 넘겨줘서 편집 가능 여부를 정할 때 쓴다.
  showToggle?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(weights);
  const [error, setError] = useState<string | null>(null);

  function startEditing() {
    setDraft(weights);
    setError(null);
    setEditing(true);
  }

  function commit() {
    const sum = draft.midterm + draft.final + draft.assignment + draft.other;
    if (sum > 100) {
      setError(`평가 비율의 합이 100%를 넘었어요 (현재 ${sum}%)`);
      return;
    }
    onChange(draft);
    setEditing(false);
  }

  const cells: { key: keyof GradeWeights; label: string }[] = [
    { key: "midterm", label: "중간" },
    { key: "final", label: "기말" },
    { key: "assignment", label: "과제" },
    { key: "other", label: "기타" },
  ];

  const isEditingView = alwaysEditing || editing;
  const liveSum = weights.midterm + weights.final + weights.assignment + weights.other;

  function setWeight(key: keyof GradeWeights, nextValue: number) {
    const clamped = clampWeight(nextValue);
    if (alwaysEditing) {
      onChange({ ...weights, [key]: clamped });
      return;
    }
    setDraft((current) => ({ ...current, [key]: clamped }));
  }

  // 네이티브 number input의 위/아래 화살표는 모바일 브라우저에서는 아예 안 보여서(데스크톱
  // 전용 UI), 폰에서는 0에서 숫자를 1씩 올릴 방법 자체가 없었다 — 터치로도 바로 누를 수 있는
  // −/+ 버튼을 따로 만들어서 모든 환경에서 똑같이 동작하게 했다.
  function adjustWeight(key: keyof GradeWeights, delta: number) {
    const current = alwaysEditing ? weights[key] : draft[key];
    setWeight(key, current + delta);
  }

  return (
    <div
      className={
        needsReview
          ? "rounded-xl border border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4"
          : "rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
      }
    >
      <div className="flex items-center justify-between">
        <span
          className={
            needsReview ? "text-sm text-amber-600 dark:text-amber-400" : "text-sm text-slate-400 dark:text-slate-500"
          }
        >
          평가 비율{needsReview ? " · 수정됨" : ""}
        </span>
        {!alwaysEditing && showToggle && (
          <button
            type="button"
            onClick={() => (editing ? commit() : startEditing())}
            className={needsReview ? "text-amber-500" : "text-sky-500 dark:text-sky-400"}
            aria-label={editing ? "평가 비율 저장" : "평가 비율 수정"}
          >
            {editing ? (
              <CheckIcon className="h-4 w-4" />
            ) : (
              <PencilIcon className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2">
        {cells.map((cell) => (
          <div
            key={cell.key}
            className="rounded-xl bg-white dark:bg-slate-900 p-3 text-center shadow-sm"
          >
            <p className="text-xs text-slate-400 dark:text-slate-500">{cell.label}</p>
            {isEditingView ? (
              <div className="mt-1 flex items-center justify-center gap-1">
                <button
                  type="button"
                  onClick={() => adjustWeight(cell.key, -1)}
                  aria-label={`${cell.label} 1 줄이기`}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                >
                  <MinusIcon className="h-3 w-3" />
                </button>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={alwaysEditing ? weights[cell.key] : draft[cell.key]}
                  onChange={(event) => setWeight(cell.key, Number(event.target.value))}
                  className="w-8 min-w-0 border-b border-sky-300 dark:border-sky-500/40 bg-transparent text-center text-base font-bold text-slate-900 dark:text-slate-50 outline-none"
                />
                <button
                  type="button"
                  onClick={() => adjustWeight(cell.key, 1)}
                  aria-label={`${cell.label} 1 늘리기`}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                >
                  <PlusIcon className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                {weights[cell.key]}%
              </p>
            )}
          </div>
        ))}
      </div>

      {!alwaysEditing && editing && error && (
        <p className="mt-2 text-xs font-semibold text-rose-500 dark:text-rose-400">{error}</p>
      )}
      {alwaysEditing && liveSum > 100 && (
        <p className="mt-2 text-xs font-semibold text-rose-500 dark:text-rose-400">
          평가 비율의 합이 100%를 넘었어요 (현재 {liveSum}%)
        </p>
      )}
    </div>
  );
}
