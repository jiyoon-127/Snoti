"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MonthCalendar, type CalendarDay } from "@/components/features/semester/MonthCalendar";
import { SubjectSummaryCard } from "@/components/features/semester/SubjectSummaryCard";
import { createClient } from "@/lib/supabase/client";
import { loadCourseSummaries, type SavedCourseSummary } from "@/lib/supabase/courses";
import { loadRoutineSummaries, type SavedRoutineSummary } from "@/lib/supabase/routines";
import { loadMonthDeadlines, CALENDAR_LEGEND } from "@/lib/supabase/calendarDeadlines";
import { loadSemester, effectiveSemesterLabel, semesterLabelFor } from "@/lib/supabase/semesters";
import { todayDateOnly } from "@/lib/scheduling/format";
import { Logo } from "@/components/ui/Logo";
import { Spinner } from "@/components/ui/Spinner";
import { PencilIcon } from "@/components/ui/icons";

// `/semester` — 학기 개요 (ui_designs/04_semester_overview.png)
const REPORT_ROUTE = "/semester/report";
const UPLOAD_ROUTE = "/semester/upload";
const SETUP_ROUTE = "/semester/setup";
const TIMETABLE_ROUTE = "/semester/timetable";
const NEW_ROUTINE_ROUTE = "/semester/routine/new";

// 과목이 5개 넘어가면 4색으로는 겹쳐서 옆 카드랑 구분이 안 됐다 — 한 학기 보통 수강 과목 수를
// 감안해 8색으로 늘렸다(그 이상이면 다시 겹치지만 흔치 않은 경우).
// sky는 일/주별 캘린더에서 "개인 일정" 전용 색으로 따로 빼뒀기 때문에(toneStyles.ts) 과목·정기
// 일정 색에는 안 쓴다 — 안 그러면 개인 일정이랑 색이 겹쳐서 구분이 안 된다.
const CARD_COLORS = [
  "bg-rose-100 dark:bg-rose-500/15",
  "bg-amber-100 dark:bg-amber-500/15",
  "bg-emerald-100 dark:bg-emerald-500/15",
  "bg-violet-100 dark:bg-violet-500/15",
  "bg-indigo-100 dark:bg-indigo-500/15",
  "bg-orange-100 dark:bg-orange-500/15",
  "bg-teal-100 dark:bg-teal-500/15",
  "bg-fuchsia-100 dark:bg-fuchsia-500/15",
];

// "YYYY-MM"을 정렬·비교하기 쉬운 정수로 바꾼다 (년*12+월).
function monthKey(year: number, month: number): number {
  return year * 12 + month;
}

function currentYearMonth(): { year: number; month: number } {
  const [year, month] = todayDateOnly().split("-").map(Number);
  return { year, month };
}

export default function SemesterOverviewPage() {
  const router = useRouter();
  const [courses, setCourses] = useState<SavedCourseSummary[] | null>(null);
  const [routines, setRoutines] = useState<SavedRoutineSummary[] | null>(null);
  const [semesterBounds, setSemesterBounds] = useState<{
    startYear: number;
    startMonth: number;
    endYear: number;
    endMonth: number;
  } | null>(null);
  const [semesterLabel, setSemesterLabel] = useState(() => semesterLabelFor(todayDateOnly()));
  const [displayedYear, setDisplayedYear] = useState(() => currentYearMonth().year);
  const [displayedMonth, setDisplayedMonth] = useState(() => currentYearMonth().month);
  const [monthLabel, setMonthLabel] = useState("");
  const [monthWeeks, setMonthWeeks] = useState<CalendarDay[][] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAddPanel, setShowAddPanel] = useState(false);

  // 마운트 시 1회: 과목 목록 + 학기 기간을 불러오고, 오늘이 학기 기간 밖이면(방학 중 등)
  // 달력이 처음부터 학기 시작달/종료달을 보여주도록 조정한다.
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [courseResult, routineResult, semester] = await Promise.all([
          loadCourseSummaries(supabase),
          loadRoutineSummaries(supabase),
          loadSemester(supabase),
        ]);
        if (cancelled) return;
        setCourses(courseResult);
        setRoutines(routineResult);

        if (semester) {
          const [startYear, startMonth] = semester.startDate.split("-").map(Number);
          const [endYear, endMonth] = semester.endDate.split("-").map(Number);
          setSemesterBounds({ startYear, startMonth, endYear, endMonth });
          setSemesterLabel(effectiveSemesterLabel(semester));

          const today = currentYearMonth();
          const todayKey = monthKey(today.year, today.month);
          if (todayKey < monthKey(startYear, startMonth)) {
            setDisplayedYear(startYear);
            setDisplayedMonth(startMonth);
          } else if (todayKey > monthKey(endYear, endMonth)) {
            setDisplayedYear(endYear);
            setDisplayedMonth(endMonth);
          }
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

  // displayedYear/displayedMonth가 바뀔 때마다(처음 마운트 포함) 그 달의 캘린더 데이터를 불러온다.
  useEffect(() => {
    let cancelled = false;

    async function loadMonth() {
      try {
        const supabase = createClient();
        const monthResult = await loadMonthDeadlines(supabase, {
          year: displayedYear,
          month: displayedMonth,
        });
        if (!cancelled) {
          setMonthLabel(monthResult.label);
          setMonthWeeks(monthResult.weeks);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "캘린더를 불러오지 못했어요."
          );
        }
      }
    }

    loadMonth();
    return () => {
      cancelled = true;
    };
  }, [displayedYear, displayedMonth]);

  function goToPrevMonth() {
    setDisplayedYear((year) => (displayedMonth === 1 ? year - 1 : year));
    setDisplayedMonth((month) => (month === 1 ? 12 : month - 1));
  }

  function goToNextMonth() {
    setDisplayedYear((year) => (displayedMonth === 12 ? year + 1 : year));
    setDisplayedMonth((month) => (month === 12 ? 1 : month + 1));
  }

  const displayedKey = monthKey(displayedYear, displayedMonth);
  const canGoPrev = !semesterBounds || displayedKey > monthKey(semesterBounds.startYear, semesterBounds.startMonth);
  const canGoNext = !semesterBounds || displayedKey < monthKey(semesterBounds.endYear, semesterBounds.endMonth);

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
        <Logo className="h-10 w-auto" />
        <div className="text-right">
          {/* 학기 기간·이름을 고치는 화면이 "과목 추가 → 직접 입력하기" 안에만 있어서 찾기 어려웠다 — 학기 이름을 누르면 바로 간다. */}
          <button
            type="button"
            onClick={() => router.push(SETUP_ROUTE)}
            aria-label={`${semesterLabel} 학기 설정`}
            className="inline-flex items-center gap-1.5"
          >
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">{semesterLabel}</h1>
            <PencilIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" />
          </button>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {courses ? `${courses.length}과목 · 시험 ${totalExams} · 과제 ${totalAssignments}` : ""}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {monthWeeks && (
          <MonthCalendar
            monthLabel={monthLabel}
            weeks={monthWeeks}
            legend={CALENDAR_LEGEND}
            onPrevMonth={goToPrevMonth}
            onNextMonth={goToNextMonth}
            canGoPrev={canGoPrev}
            canGoNext={canGoNext}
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

        <div className="mt-6 flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">정기 일정</p>
          <button
            type="button"
            onClick={() => router.push(NEW_ROUTINE_ROUTE)}
            className="text-sm font-semibold text-sky-600 dark:text-sky-400"
          >
            + 추가
          </button>
        </div>

        {routines && routines.length === 0 && (
          <p className="mt-3 text-sm text-slate-400 dark:text-slate-500">
            아직 등록된 정기 일정이 없어요.
          </p>
        )}

        {routines && routines.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            {routines.map((routine, index) => (
              <SubjectSummaryCard
                key={routine.id}
                name={routine.name}
                summary={routine.meetingCount > 0 ? `주 ${routine.meetingCount}회` : "시간 미정"}
                colorClass={CARD_COLORS[((courses?.length ?? 0) + index) % CARD_COLORS.length]}
                onClick={() => router.push(`/semester/routine/${routine.id}`)}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => router.push(REPORT_ROUTE)}
          className="mt-6 text-sm font-semibold text-sky-600 dark:text-sky-400"
        >
          한 학기 리포트 보기 →
        </button>
      </div>

      {/* 전역 레이아웃(MainLayout)이 이미 바깥에서 스크롤을 처리해서, 여기서 flex-1로 "맨 아래
          고정"을 시도해도 실제로는 안 먹히고 그냥 콘텐츠 맨 끝에 놓여 스크롤해야만 보였다 —
          "일정 추가" 플로팅 버튼(GlobalFab)은 fixed라 항상 보이는데 이 버튼만 안 그래서 헷갈린다는
          피드백으로, sticky로 바꿔서 화면 아래에 항상 붙어있게 했다. */}
      <div className="sticky bottom-0 bg-white dark:bg-slate-950 px-4 pb-8 pt-4">
        {showAddPanel && (
          <>
          <div className="mb-2 flex items-center gap-2">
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
          {/* 시간표 캡처 한 장으로 여러 과목을 만들거나, KLMS로 만든 과목의 수업 시간을 한 번에 채운다. */}
          <button
            type="button"
            onClick={() => router.push(TIMETABLE_ROUTE)}
            className="mb-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-600 dark:text-slate-300"
          >
            시간표 사진으로 여러 과목 한 번에 →
          </button>
          </>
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
