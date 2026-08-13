"use client";

import { useState } from "react";
import { buildManualRequest, type ParsedRequest } from "@/components/features/quickadd/quickAddMocks";

export function ManualInputPanel({
  onSubmit,
}: {
  onSubmit: (request: ParsedRequest) => void;
}) {
  const [subject, setSubject] = useState("");
  const [dueLabel, setDueLabel] = useState("");
  const [splitCount, setSplitCount] = useState(1);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label className="text-sm text-slate-500">과목 / 할 일</label>
        <input
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          placeholder="예: 자료구조 과제"
          className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3 text-base text-slate-900 outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label className="text-sm text-slate-500">마감일</label>
        <input
          value={dueLabel}
          onChange={(event) => setDueLabel(event.target.value)}
          placeholder="예: 5월 20일 (화)"
          className="mt-1 w-full rounded-xl border border-slate-200 px-4 py-3 text-base text-slate-900 outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <p className="text-sm text-slate-500">수행 방식</p>
        <div className="mt-1 flex gap-2">
          <button
            type="button"
            onClick={() => setSplitCount(1)}
            className={
              splitCount === 1
                ? "flex-1 rounded-xl bg-sky-100 py-3 text-sm font-bold text-sky-700"
                : "flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-500"
            }
          >
            한 번에
          </button>
          <button
            type="button"
            onClick={() => setSplitCount(2)}
            className={
              splitCount > 1
                ? "flex-1 rounded-xl bg-sky-100 py-3 text-sm font-bold text-sky-700"
                : "flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-500"
            }
          >
            나눠서
          </button>
        </div>
      </div>

      <button
        type="button"
        disabled={!subject.trim()}
        onClick={() => onSubmit(buildManualRequest({ subject, dueLabel, splitCount }))}
        className="mt-1 w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:bg-slate-100 disabled:text-slate-400"
      >
        확인
      </button>
    </div>
  );
}
