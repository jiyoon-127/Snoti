"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { ExamStudyPlanner } from "@/components/features/schedule/ExamStudyPlanner";
import { createClient } from "@/lib/supabase/client";
import { loadExamHubEntries, type ExamHubEntry } from "@/lib/supabase/examHub";
import { examCardStyle } from "@/components/features/home/UpcomingExamCard";

// `/exams` — 과목 상관없이 "지금 당장 준비해야 할 시험"만 한곳에 모아보는 화면. 홈 탭 "시험 준비"
// 옆 "시험" 버튼으로 들어온다. 대체 과제(시험 대신 과제로 대체)도 여기 같이 뜬다.
const HOME_ROUTE = "/home";

function formatDDayLabel(daysUntil: number): string {
  if (daysUntil === 0) return "오늘 시험";
  return `D-${daysUntil}`;
}

function formatDateLabel(dateIso: string): string {
  const [, month, day] = dateIso.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}

export default function ExamsPage() {
  const router = useRouter();
  const [entries, setEntries] = useState<ExamHubEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showPlanner, setShowPlanner] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const result = await loadExamHubEntries(supabase);
        if (!cancelled) setEntries(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "시험을 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSelect(entry: ExamHubEntry) {
    if (entry.isSubstituted && entry.assignmentId) {
      router.push(`/assignments/${entry.assignmentId}`);
      return;
    }
    router.push(`/exams/${entry.courseId}/${entry.kind}`);
  }

  if (!loadError && entries === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => showPlanner ? setShowPlanner(false) : router.push(HOME_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <h1 className="flex-1 text-xl font-bold text-slate-900 dark:text-slate-50">시험</h1>
        <button type="button" onClick={() => setShowPlanner((current) => !current)} aria-expanded={showPlanner} className="text-sm font-semibold text-sky-500 dark:text-sky-400">
          {showPlanner ? "시험 목록" : "전체 계획"}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        {showPlanner && <ExamStudyPlanner />}
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {entries && entries.length === 0 && (
          <p className="px-1 text-sm text-slate-400 dark:text-slate-500">다가오는 시험이 없어요</p>
        )}

        {entries && entries.length > 0 && (
          <div className="flex flex-col gap-2">
            {entries.map((entry) => {
              const style = examCardStyle(entry.daysUntil);
              return (
              <button
                key={`${entry.courseId}-${entry.kind}`}
                type="button"
                onClick={() => handleSelect(entry)}
                className={`flex items-center gap-3 rounded-xl border p-4 text-left ${style.card}`}
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-base font-bold text-slate-900 dark:text-slate-50">
                    {entry.courseName} {entry.examLabel}
                    {entry.isSubstituted && (
                      <span className={`ml-1.5 text-xs font-semibold ${style.dDay}`}>
                        과제로 대체됨
                      </span>
                    )}
                  </span>
                  <span className="text-sm text-slate-500 dark:text-slate-400">
                    {formatDateLabel(entry.dueDate)} · 평가 비중 {entry.gradeWeightPercent}%
                  </span>
                </div>
                <span className={`shrink-0 text-sm font-bold ${style.dDay}`}>
                  {formatDDayLabel(entry.daysUntil)}
                </span>
              </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
