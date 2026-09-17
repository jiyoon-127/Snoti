"use client";

import { useEffect, useState } from "react";
import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";
import { DURATION_OPTIONS, DURATION_MINUTES, type DurationValue } from "@/components/features/quickadd/DurationChips";
import { createClient } from "@/lib/supabase/client";
import { loadCourseSummaries, type SavedCourseSummary } from "@/lib/supabase/courses";

const DEFAULT_DURATION: Exclude<DurationValue, "custom"> = 2;

type EntryKind = "course" | "appointment";

export function ManualInputPanel({
  onSubmit,
}: {
  onSubmit: (task: AnalyzedQuickTask, meta: { source: "manual" }) => void;
}) {
  const [kind, setKind] = useState<EntryKind>("course");
  const [courses, setCourses] = useState<SavedCourseSummary[] | null>(null);
  const [courseId, setCourseId] = useState("");
  const [subject, setSubject] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [appointmentTime, setAppointmentTime] = useState("");
  const [splitCount, setSplitCount] = useState(1);
  const [duration, setDuration] = useState<DurationValue>(DEFAULT_DURATION);
  const [customMinutes, setCustomMinutes] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const result = await loadCourseSummaries(supabase);
        if (!cancelled) setCourses(result);
      } catch {
        // 과목 목록을 못 불러와도 "약속"으로는 그대로 입력할 수 있어야 하니 조용히 무시한다.
        if (!cancelled) setCourses([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function resolveMinutes(): number {
    if (duration === "custom") {
      const parsed = Number(customMinutes);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : DURATION_MINUTES[DEFAULT_DURATION];
    }
    return DURATION_MINUTES[duration];
  }

  // 약속은 "마감"이 아니라 "그 시각에 있는 일"이라, 날짜만이 아니라 실제 시각까지 넘긴다.
  // 시각을 안 정했으면(약속인데 몇 시인지 모르는 경우) 예전처럼 23:59로 넘겨서, 뒷단에서
  // "정확한 시각을 모르니 자동 배치/직접 고르기로 넘어가야 하는 경우"로 처리되게 한다.
  function resolveDueAt(): string | null {
    if (!dueDate) return null;
    if (kind === "appointment" && appointmentTime) {
      return `${dueDate}T${appointmentTime}:00+09:00`;
    }
    return `${dueDate}T23:59:00+09:00`;
  }

  function handleSubmit() {
    // AI를 거치지 않고 사용자가 입력한 값을 그대로 옮긴다.
    // 예상 소요시간도 이 화면에서 바로 받아서, 나중에 "한 가지만 더" 같은 추가 질문 없이 바로 배치까지 간다.
    const selectedCourse = kind === "course" ? (courses ?? []).find((course) => course.id === courseId) : undefined;
    const task: AnalyzedQuickTask = {
      title: subject.trim() || "직접 입력한 일정",
      category: kind,
      courseNameGuess: selectedCourse?.name ?? null,
      courseId: selectedCourse?.id ?? null,
      dueAt: resolveDueAt(),
      estimatedMinutes: resolveMinutes(),
      prefersSplit: kind === "course" && splitCount > 1,
      mockMode: false,
    };
    onSubmit(task, { source: "manual" });
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400">종류</p>
        <div className="mt-1 flex gap-2">
          <button
            type="button"
            onClick={() => setKind("course")}
            className={
              kind === "course"
                ? "flex-1 rounded-xl bg-sky-100 dark:bg-sky-500/15 py-3 text-sm font-bold text-sky-700 dark:text-sky-300"
                : "flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
            }
          >
            과목 관련
          </button>
          <button
            type="button"
            onClick={() => setKind("appointment")}
            className={
              kind === "appointment"
                ? "flex-1 rounded-xl bg-sky-100 dark:bg-sky-500/15 py-3 text-sm font-bold text-sky-700 dark:text-sky-300"
                : "flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
            }
          >
            약속 · 개인 일정
          </button>
        </div>
      </div>

      {kind === "course" && (
        <div>
          <label className="text-sm text-slate-500 dark:text-slate-400">과목</label>
          {courses !== null && courses.length === 0 ? (
            <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">
              등록된 과목이 없어요. 학기 탭에서 먼저 과목을 추가해주세요.
            </p>
          ) : (
            <select
              value={courseId}
              onChange={(event) => setCourseId(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
            >
              <option value="">과목 선택 안 함</option>
              {(courses ?? []).map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <div>
        <label className="text-sm text-slate-500 dark:text-slate-400">
          {kind === "course" ? "과제 / 할 일" : "약속 이름"}
        </label>
        <input
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          placeholder={kind === "course" ? "예: 자료구조 과제" : "예: 치과 예약"}
          className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />
      </div>
      <div>
        <label className="text-sm text-slate-500 dark:text-slate-400">
          {kind === "course" ? "마감일" : "날짜"}
        </label>
        <div className="mt-1 flex gap-2">
          <input
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
          />
          {kind === "appointment" && (
            <input
              type="time"
              step={300}
              value={appointmentTime}
              onChange={(event) => setAppointmentTime(event.target.value)}
              disabled={!dueDate}
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400 disabled:opacity-40"
            />
          )}
        </div>
        {kind === "appointment" && !appointmentTime && (
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            약속 시간을 정하면 그 시각에 바로 잡아드려요. 안 정하면 빈 시간을 찾아드려요.
          </p>
        )}
      </div>
      <div>
        <label className="text-sm text-slate-500 dark:text-slate-400">예상 소요시간</label>
        <div className="mt-1 flex flex-wrap gap-2">
          {DURATION_OPTIONS.map((option) => {
            const selected = option.value === duration;
            return (
              <button
                key={option.label}
                type="button"
                onClick={() => setDuration(option.value)}
                className={
                  selected
                    ? "rounded-full border border-sky-400 bg-sky-50 dark:bg-sky-500/10 px-4 py-2 text-sm font-bold text-sky-600 dark:text-sky-400"
                    : "rounded-full border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-500 dark:text-slate-400"
                }
              >
                {option.label}
              </button>
            );
          })}
        </div>
        {duration === "custom" && (
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={customMinutes}
            onChange={(event) => setCustomMinutes(event.target.value)}
            placeholder="분 단위로 입력 (예: 90)"
            className="mt-2 w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
          />
        )}
      </div>
      {kind === "course" && (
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
      )}

      <button
        type="button"
        disabled={!subject.trim()}
        onClick={handleSubmit}
        className="mt-1 w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500"
      >
        확인
      </button>
    </div>
  );
}
