"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MonthCalendar, type CalendarDay } from "@/components/features/semester/MonthCalendar";
import { SubjectSummaryCard } from "@/components/features/semester/SubjectSummaryCard";
import { createClient } from "@/lib/supabase/client";
import { loadCourseSummaries, type SavedCourseSummary } from "@/lib/supabase/courses";
import { loadMonthDeadlines, CALENDAR_LEGEND } from "@/lib/supabase/calendarDeadlines";
import { Logo } from "@/components/ui/Logo";
import { Spinner } from "@/components/ui/Spinner";

// `/semester` — 학기 개요 (ui_designs/04_semester_overview.png)
const SEMESTER_LABEL = "2026년 1학기";
const REPORT_ROUTE = "/semester/report";
const UPLOAD_ROUTE = "/semester/upload";
const SETUP_ROUTE = "/semester/setup";

const CARD_COLORS = ["bg-rose-100 dark:bg-rose-500/15", "bg-amber-100 dark:bg-amber-500/15", "bg-emerald-100 dark:bg-emerald-500/15", "bg-violet-100 dark:bg-violet-500/15"];

export default function SemesterOverviewPage() {
  const router = useRouter();
  const [courses, setCourses] = useState<SavedCourseSummary[] | null>(null);
  const [monthLabel, setMonthLabel] = useState("");
  const [monthWeeks, setMonthWeeks] = useState<CalendarDay[][] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAddPanel, setShowAddPanel] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [courseResult, monthResult] = await Promise.all([
          loadCourseSummaries(supabase),
          loadMonthDeadlines(supabase),
        ]);
        if (!cancelled) {
          setCourses(courseResult);
          setMonthLabel(monthResult.label);
          setMonthWeeks(monthResult.weeks);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "과목을 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const totalExams = courses?.reduce((sum, course) => sum + course.examCount, 0) ?? 0;
  const totalAssignments =
    courses?.reduce((sum, course) => sum + course.assignmentCount, 0) ?? 0;

  if (courses === null && !loadError) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pt-6">
        <Logo className="h-9 w-auto" />
        <div className="text-right">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">{SEMESTER_LABEL}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {courses ? `${courses.length}과목 · 시험 ${totalExams} · 과제 ${totalAssignments}` : ""}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
        {monthWeeks && (
          <MonthCalendar
            monthLabel={monthLabel}
            legendHint="시험·과제·마감"
            weeks={monthWeeks}
            legend={CALENDAR_LEGEND}
          />
        )}

        {loadError && (
          <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {courses && courses.length === 0 && (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">아직 등록된 과목이 없어요.</p>
          </div>
        )}

        {courses && courses.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            {courses.map((course, index) => (
              <SubjectSummaryCard
                key={course.id}
                name={course.name}
                summary={`시험${course.examCount} · 과제${course.assignmentCount}`}
                colorClass={CARD_COLORS[index % CARD_COLORS.length]}
                onClick={() => router.push(`/semester/course/${course.id}`)}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => router.push(REPORT_ROUTE)}
          className="mt-4 text-sm font-semibold text-sky-600 dark:text-sky-400"
        >
          한 학기 리포트 보기 →
        </button>
      </div>

      <div className="px-4 pb-8 pt-4">
        {showAddPanel && (
          <div className="mb-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.push(UPLOAD_ROUTE)}
              className="flex-1 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
            >
              강의계획서 업로드 →
            </button>
            <button
              type="button"
              onClick={() => router.push(SETUP_ROUTE)}
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-600 dark:text-slate-300"
            >
              직접 입력하기 →
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => setShowAddPanel((current) => !current)}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          + 과목 추가
        </button>
      </div>
    </div>
  );
}
