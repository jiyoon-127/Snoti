"use client";

import { useState } from "react";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";

export function ManualInputPanel({
  onSubmit,
}: {
  onSubmit: (task: AnalyzedQuickTask, meta: { source: "manual" }) => void;
}) {
  const [subject, setSubject] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [splitCount, setSplitCount] = useState(1);

  function handleSubmit() {
    // AI를 거치지 않고 사용자가 입력한 값을 그대로 옮긴다 (과목 대조도 하지 않음).
    const task: AnalyzedQuickTask = {
      title: subject.trim() || "직접 입력한 일정",
      category: "other",
      courseNameGuess: null,
      courseId: null,
      dueAt: dueDate ? `${dueDate}T23:59:00+09:00` : null,
      estimatedMinutes: null,
      prefersSplit: splitCount > 1,
      mockMode: false,
    };
    onSubmit(task, { source: "manual" });
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label className="text-sm text-slate-500 dark:text-slate-400">과목 / 할 일</label>
        <input
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          placeholder="예: 자료구조 과제"
          className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label className="text-sm text-slate-500 dark:text-slate-400">마감일</label>
        <input
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400">수행 방식</p>
        <div className="mt-1 flex gap-2">
          <button
            type="button"
            onClick={() => setSplitCount(1)}
            className={
              splitCount === 1
                ? "flex-1 rounded-xl bg-sky-100 dark:bg-sky-500/15 py-3 text-sm font-bold text-sky-700 dark:text-sky-300"
                : "flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
            }
          >
            한 번에
          </button>
          <button
            type="button"
            onClick={() => setSplitCount(2)}
            className={
              splitCount > 1
                ? "flex-1 rounded-xl bg-sky-100 dark:bg-sky-500/15 py-3 text-sm font-bold text-sky-700 dark:text-sky-300"
                : "flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
            }
          >
            나눠서
          </button>
        </div>
      </div>

      <button
        type="button"
        disabled={!subject.trim()}
        onClick={handleSubmit}
        className="mt-1 w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500"
      >
        확인
      </button>
    </div>
  );
}
