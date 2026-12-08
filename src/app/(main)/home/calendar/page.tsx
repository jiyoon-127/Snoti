"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MonthCalendar, type CalendarDay } from "@/components/features/semester/MonthCalendar";
import { WeekGrid } from "@/components/features/schedule/WeekGrid";
import { DayAgenda } from "@/components/features/schedule/DayAgenda";
import { useCalendarUndo } from "@/components/features/schedule/CalendarUndoProvider";
import { DeletedScheduleCard } from "@/components/features/schedule/DeletedScheduleCard";
import { ConflictBanner } from "@/components/features/schedule/ConflictBanner";
import { DuplicateBanner } from "@/components/features/schedule/DuplicateBanner";
import { AssignmentDuplicateBanner } from "@/components/features/syllabus/AssignmentDuplicateBanner";
import { ChevronLeftIcon, ChevronRightIcon, RefreshIcon } from "@/components/ui/icons";
import { CALENDAR_CONNECT_ROUTE } from "@/lib/routes";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { logRebalanceChoice } from "@/lib/supabase/pilotEvents";
import { conflictDismissalKey, dismissConflict, loadConflictDismissals } from "@/lib/supabase/conflictDismissals";
import {
  loadScheduleBlocks,
  confirmCalendarImportDuplicate,
  dismissCalendarImportDuplicate,
  type UiScheduleBlock,
} from "@/lib/supabase/scheduleBlocks";
import {
  loadMonthDeadlines,
  loadAssignmentsDueOn,
  loadExamsDueOn,
  loadCourseDeadlinesInRange,
  CALENDAR_LEGEND,
  type DueAssignment,
  type DueExam,
  type CourseDeadline,
} from "@/lib/supabase/calendarDeadlines";
import { confirmAssignmentDuplicate, dismissAssignmentDuplicate, loadCourseSummaries } from "@/lib/supabase/courses";
import { loadRoutineSummaries } from "@/lib/supabase/routines";
import { loadSemester } from "@/lib/supabase/semesters";
import { buildCourseColorIndexMap } from "@/lib/scheduling/courseColors";
import { isImportedAllDayEvent } from "@/lib/scheduling/placeStudyBlocks";
import {
  buildCurrentWeek,
  todayDateOnly,
  toTimeRangeLabel,
  toDateLabel,
  addDaysIso,
  scheduleBlockDisplayTitle,
  toDateOnly,
} from "@/lib/scheduling/format";

// `/home/calendar` — 일별·주별·월별 캘린더 (일 뷰: ui_designs/17_conflict.png)
type ViewMode = "day" | "week" | "month";

const VIEW_OPTIONS: { key: ViewMode; label: string }[] = [
  { key: "day", label: "일" },
  { key: "week", label: "주" },
  { key: "month", label: "월" },
];

const REBALANCE_ROUTE = "/home/calendar/rebalance";

// "YYYY-MM"을 정렬·비교하기 쉬운 정수로 바꾼다 (년*12+월) — /semester 페이지와 같은 방식.
function monthKey(year: number, month: number): number {
  return year * 12 + month;
}

function currentYearMonth(): { year: number; month: number } {
  const [year, month] = todayDateOnly().split("-").map(Number);
  return { year, month };
}

// 외부 캘린더의 하루 종일 일정(공휴일·행사 등, 표시용일 수 있음)과 길이가 0인 마감 표시는 그 시간을
// 실제로 쓰는 일이 아니라서 공부와 "겹친다"고 보지 않는다 — 안 그러면 그날 공부마다 겹침 알림이 뜬다.
// 배치도 같은 기준(isImportedAllDayEvent)으로 이런 일정을 빈 시간 계산에서 뺀다.
function occupiesTime(block: UiScheduleBlock): boolean {
  return (
    Date.parse(block.endsAt) > Date.parse(block.startsAt) &&
    !isImportedAllDayEvent({
      starts_at: block.startsAt,
      ends_at: block.endsAt,
      calendar_import_id: block.calendarImportId ?? null,
    })
  );
}

// 그날 일정 중 실제로 시간이 겹치는 쌍을 찾는다. study 블록만 옮길 수 있으니(수업/개인 일정은 고정),
// 겹치는 쌍 중 study 쪽이 있는 첫 번째 쌍만 처리한다 (3개 이상 겹치는 복잡한 경우는 이번 범위 밖).
// 사용자가 이미 괜찮다고 한(취소한) 겹침은 건너뛴다 — 예전엔 취소를 기억하지 않아 화면에 들어올
// 때마다 같은 겹침을 또 물어서 알림이 계속 뜬다는 피드백이 있었다.
function findConflict(
  blocks: UiScheduleBlock[],
  dismissed: Set<string>
): { studyBlock: UiScheduleBlock; otherBlock: UiScheduleBlock } | null {
  const candidates = blocks.filter(occupiesTime);
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      const overlaps =
        new Date(a.startsAt).getTime() < new Date(b.endsAt).getTime() &&
        new Date(b.startsAt).getTime() < new Date(a.endsAt).getTime();
      if (!overlaps) continue;

      const pair =
        a.tone === "study" ? { studyBlock: a, otherBlock: b } : b.tone === "study" ? { studyBlock: b, otherBlock: a } : null;
      if (pair && !dismissed.has(conflictDismissalKey(pair))) return pair;
    }
  }
  return null;
}

export default function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ resolved?: string; date?: string }>;
}) {
  const router = useRouter();
  const { deletions, revision, restoringIds, error: undoError, undo } = useCalendarUndo();
  const deletedBlocks = deletions.flatMap((deletion) => deletion.blocks.map((block) => ({ ...block, deletionId: deletion.id })));
  const { resolved, date } = use(searchParams);
  const [view, setView] = useState<ViewMode>("day");
  // 재배치 화면에서 방금 해결하고 돌아온 경우 — 이번 방문에서는 겹침 배너를 띄우지 않는다.
  const dismissedConflict = resolved === "1";
  // "일정이 겹쳐요"에서 취소한 겹침(계정 단위로 DB에 저장) — 그날 일정을 불러올 때 같이 불러온다.
  const [dismissedConflicts, setDismissedConflicts] = useState<Set<string>>(new Set());

  async function handleDismissConflict(studyBlock: UiScheduleBlock, otherBlock: UiScheduleBlock) {
    const pair = { studyBlock, otherBlock };
    setDismissedConflicts((current) => new Set(current).add(conflictDismissalKey(pair)));
    const supabase = createClient();
    try {
      await dismissConflict(supabase, pair);
    } catch {
      // 저장에 실패해도 이번 방문에서는 숨긴다(다음에 한 번 더 물을 뿐이다).
    }
    // 재배치 제안을 받아들이지 않은 것도 기록해야 "재조정 수락률"이 받아들인 쪽으로만 치우치지 않는다.
    await logRebalanceChoice(supabase, "conflict", "dismissed");
  }

  // "내일 일정 보기"(스트릭 화면)처럼 특정 날짜를 바로 보여주고 싶을 때 ?date=YYYY-MM-DD로 넘긴다.
  const [displayedDate, setDisplayedDate] = useState(() => date || todayDateOnly());
  const [weekOffset, setWeekOffset] = useState(0);
  // 일별 보기의 "과제 마감 N개" 줄을 펼쳤는지(기본은 접힘).
  const [deadlinesOpen, setDeadlinesOpen] = useState(false);
  const [dayItems, setDayItems] = useState<UiScheduleBlock[] | null>(null);
  const [dueAssignments, setDueAssignments] = useState<DueAssignment[]>([]);
  const [dueExams, setDueExams] = useState<DueExam[]>([]);
  const [weekBlocks, setWeekBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [weekCourseDeadlines, setWeekCourseDeadlines] = useState<CourseDeadline[]>([]);
  const [monthLabel, setMonthLabel] = useState("");
  const [monthWeeks, setMonthWeeks] = useState<CalendarDay[][] | null>(null);
  const [semesterBounds, setSemesterBounds] = useState<{
    startYear: number;
    startMonth: number;
    endYear: number;
    endMonth: number;
  } | null>(null);
  const [displayedYear, setDisplayedYear] = useState(() => currentYearMonth().year);
  const [displayedMonth, setDisplayedMonth] = useState(() => currentYearMonth().month);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 학기 탭 과목 카드와 같은 색 순서를 쓰려고(courseColors.ts), 과목을 생성일 순으로 한 번 불러와
  // id -> 색 인덱스 맵을 만들어둔다. 주별 보기의 WeekGrid에 그대로 내려준다.
  const [courseColorIndexById, setCourseColorIndexById] = useState<Map<string, number>>(new Map());

  // 마운트 시 1회: 학기 기간을 불러와서, 월 보기 이전/다음 버튼을 학기 시작~종료달로 제한한다.
  useEffect(() => {
    let cancelled = false;

    async function loadSemesterBounds() {
      try {
        const supabase = createClient();
        const semester = await loadSemester(supabase);
        if (cancelled || !semester) return;
        const [startYear, startMonth] = semester.startDate.split("-").map(Number);
        const [endYear, endMonth] = semester.endDate.split("-").map(Number);
        setSemesterBounds({ startYear, startMonth, endYear, endMonth });
      } catch {
        // 학기 기간을 못 불러와도 월 보기 자체는 그대로 쓸 수 있어야 하니 조용히 무시한다.
      }
    }

    loadSemesterBounds();
    return () => {
      cancelled = true;
    };
  }, []);

  // 마운트 시 1회: 주별 보기 색을 학기 탭 과목/정기 일정 카드와 맞추기 위한 인덱스 맵.
  useEffect(() => {
    let cancelled = false;

    async function loadCourseColors() {
      try {
        const supabase = createClient();
        const [courses, routines] = await Promise.all([
          loadCourseSummaries(supabase),
          loadRoutineSummaries(supabase),
        ]);
        if (!cancelled) {
          setCourseColorIndexById(
            buildCourseColorIndexMap(courses.map((c) => c.id), routines.map((r) => r.id))
          );
        }
      } catch {
        // 못 불러와도 WeekGrid가 자체 해시로 대체 색을 쓰니 조용히 무시한다.
      }
    }

    loadCourseColors();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();

        if (view === "day") {
          const [result, dueResult, dueExamResult] = await Promise.all([
            loadScheduleBlocks(supabase, { from: displayedDate, to: displayedDate }),
            loadAssignmentsDueOn(supabase, displayedDate),
            loadExamsDueOn(supabase, displayedDate),
          ]);
          const dismissed = await loadConflictDismissals(
            supabase,
            result.filter((block) => block.tone === "study").map((block) => block.id)
          );
          if (!cancelled) {
            setDismissedConflicts(dismissed);
            setDayItems(result);
            setDueAssignments(dueResult);
            setDueExams(dueExamResult);
          }
        } else if (view === "week") {
          const days = buildCurrentWeek(weekOffset);
          const from = days[0].dateIso;
          const to = days[days.length - 1].dateIso;
          const [result, deadlines] = await Promise.all([
            loadScheduleBlocks(supabase, { from, to }),
            loadCourseDeadlinesInRange(supabase, from, to),
          ]);
          if (!cancelled) {
            setWeekBlocks(result);
            setWeekCourseDeadlines(deadlines);
          }
        } else {
          const { label, weeks } = await loadMonthDeadlines(supabase, {
            year: displayedYear,
            month: displayedMonth,
          });
          if (!cancelled) {
            setMonthLabel(label);
            setMonthWeeks(weeks);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "일정을 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [view, displayedDate, weekOffset, displayedYear, displayedMonth, revision]);

  function goToPrevDay() {
    setDisplayedDate((date) => addDaysIso(date, -1));
  }

  function goToNextDay() {
    setDisplayedDate((date) => addDaysIso(date, 1));
  }

  function goToPrevWeek() {
    setWeekOffset((offset) => offset - 1);
  }

  function goToNextWeek() {
    setWeekOffset((offset) => offset + 1);
  }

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

  function handleSelectBlock(block: UiScheduleBlock) {
    router.push(`/home/calendar/block/${block.id}`);
  }

  // "맞아요, 지우기" — 가져온 일정이 기존 과제와 같은 거라고 확인됨 → 가져온 쪽만 지운다.
  async function handleConfirmDuplicate(blockId: string) {
    try {
      const supabase = createClient();
      await confirmCalendarImportDuplicate(supabase, blockId);
      setDayItems((items) => (items ?? []).filter((item) => item.id !== blockId));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "처리하지 못했어요.");
    }
  }

  // "아니에요, 둘 다 둘게요" — 다른 일정이라고 확인됨 → 둘 다 두고 의심 표시만 지운다.
  async function handleDismissDuplicate(blockId: string) {
    try {
      const supabase = createClient();
      await dismissCalendarImportDuplicate(supabase, blockId);
      setDayItems((items) =>
        (items ?? []).map((item) =>
          item.id === blockId ? { ...item, possibleDuplicateOfAssignmentId: null } : item
        )
      );
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "처리하지 못했어요.");
    }
  }

  // "맞아요" — 같은 과목·같은 날짜인 과제 둘 중 고른 쪽을 지운다.
  async function handleConfirmAssignmentDuplicate(deleteId: string) {
    try {
      const supabase = createClient();
      await confirmAssignmentDuplicate(supabase, deleteId);
      setDueAssignments((items) => items.filter((item) => item.id !== deleteId));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "처리하지 못했어요.");
    }
  }

  // "아니에요, 둘 다 둘게요" — 의심 표시만 지운다.
  async function handleDismissAssignmentDuplicate(assignmentId: string) {
    try {
      const supabase = createClient();
      await dismissAssignmentDuplicate(supabase, assignmentId);
      setDueAssignments((items) =>
        items.map((item) =>
          item.id === assignmentId
            ? { ...item, possibleDuplicateOfId: null, possibleDuplicateOfTitle: null }
            : item
        )
      );
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "처리하지 못했어요.");
    }
  }

  const weekDaysForView = buildCurrentWeek(weekOffset);
  const weekRangeLabel = `${weekDaysForView[0].dateIso.slice(5).replace("-", "/")} ~ ${weekDaysForView[weekDaysForView.length - 1].dateIso.slice(5).replace("-", "/")}`;

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-4 pt-6">
        {/* 하단 탭이 된 뒤로(예전 "친구" 탭 자리) 홈으로 돌아가는 뒤로 버튼은 뺐다. */}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">캘린더</h1>
          {/* 캘린더 연동(Google 캘린더·구독 주소·.ics·KLMS 가져오기) — 예전엔 설정 화면에 있었다. */}
          <button
            type="button"
            onClick={() => router.push(CALENDAR_CONNECT_ROUTE)}
            className="flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            <RefreshIcon className="h-4 w-4" />
            연동
          </button>
        </div>
        <div className="mt-4 flex gap-2">
          {VIEW_OPTIONS.map((option) => {
            const selected = option.key === view;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => setView(option.key)}
                className={
                  selected
                    ? "flex-1 rounded-full bg-sky-100 dark:bg-sky-500/15 py-2.5 text-sm font-bold text-sky-700 dark:text-sky-300"
                    : "flex-1 rounded-full border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-500 dark:text-slate-400"
                }
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}
        {undoError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">{undoError}</p>}
        {deletedBlocks.length > 0 && <p role="status" className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          흐린 일정의 시간은 비어 있어요. 캘린더를 나가기 전까지 되돌릴 수 있어요.
        </p>}

        {view === "day" && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={goToPrevDay}
                aria-label="전날"
                className="p-1 text-slate-400 dark:text-slate-500"
              >
                <ChevronLeftIcon className="h-4 w-4" />
              </button>
              <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                {toDateLabel(`${displayedDate}T12:00:00+09:00`)}
              </p>
              <button
                type="button"
                onClick={goToNextDay}
                aria-label="다음날"
                className="p-1 text-slate-400 dark:text-slate-500"
              >
                <ChevronRightIcon className="h-4 w-4" />
              </button>
            </div>

            {dayItems === null ? (
              <div className="flex justify-center py-16">
                <Spinner />
              </div>
            ) : (
              <>
                {/* 시험·과제 마감은 한 줄짜리로 — 예전엔 카드 하나가 세 줄(종류/제목/시각)이라 마감 두 개만
                    있어도 아래 일정 목록이 너무 밑으로 밀렸다(2026-12-08). */}
                {dueExams.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    {dueExams.map((exam) => (
                      <button
                        key={`${exam.courseId}-${exam.kind}`}
                        type="button"
                        onClick={() => router.push(`/exams/${exam.courseId}/${exam.kind}`)}
                        className="flex items-center gap-2 rounded-lg bg-exam-50 px-3 py-2.5 text-left dark:bg-exam-500/10"
                      >
                        <span className="shrink-0 text-xs font-bold text-exam-600 dark:text-exam-300">시험</span>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                          {exam.courseName} {exam.examLabel}
                        </span>
                        <span className="shrink-0 text-xs text-exam-700/80 dark:text-exam-300/80">
                          비중 {exam.gradeWeightPercent}%
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {dueAssignments.length > 0 && (() => {
                  // 중복 배너 하나로 양쪽을 다 보여주니, 배너에 들어간 과제는 아래 일반
                  // 카드로 또 안 보여준다. 중복 배너는 확인이 필요해서 접지 않고 항상 보여준다.
                  const coveredIds = new Set<string>();
                  for (const assignment of dueAssignments) {
                    if (assignment.possibleDuplicateOfId) {
                      coveredIds.add(assignment.id);
                      coveredIds.add(assignment.possibleDuplicateOfId);
                    }
                  }
                  const duplicates = dueAssignments.filter(
                    (assignment) => assignment.possibleDuplicateOfId && assignment.possibleDuplicateOfTitle
                  );
                  const plain = dueAssignments.filter((assignment) => !coveredIds.has(assignment.id));
                  const dueTimesLabel = [...new Set(plain.map((assignment) => assignment.dueTime ?? "23:59"))]
                    .sort()
                    .map((time) => `${time}까지`)
                    .join(", ");
                  return (
                    <div className="flex flex-col gap-2">
                      {duplicates.map((assignment) => (
                        <AssignmentDuplicateBanner
                          key={assignment.id}
                          titleA={assignment.title}
                          titleB={assignment.possibleDuplicateOfTitle as string}
                          onDeleteA={() => handleConfirmAssignmentDuplicate(assignment.id)}
                          onDeleteB={() =>
                            handleConfirmAssignmentDuplicate(assignment.possibleDuplicateOfId as string)
                          }
                          onDismiss={() => handleDismissAssignmentDuplicate(assignment.id)}
                        />
                      ))}
                      {plain.length > 0 && (
                        // 과제 마감은 "과제 마감 N개" 한 줄로 접어두고, 누르면 예전 카드로 펼친다 —
                        // 카드가 하나에 세 줄이라 마감 두 개만 있어도 아래 일정이 너무 밑으로 밀렸다(2026-12-08).
                        <button
                          type="button"
                          onClick={() => setDeadlinesOpen((open) => !open)}
                          aria-expanded={deadlinesOpen}
                          className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2.5 text-left dark:bg-violet-500/10"
                        >
                          <span className="text-sm font-bold text-violet-600 dark:text-violet-400">
                            과제 마감 {plain.length}개
                          </span>
                          <span className="min-w-0 flex-1 truncate text-xs text-violet-600/80 dark:text-violet-300/80">
                            {dueTimesLabel}
                          </span>
                          <ChevronRightIcon
                            className={`h-4 w-4 shrink-0 text-violet-400 transition-transform ${deadlinesOpen ? "-rotate-90" : "rotate-90"}`}
                          />
                        </button>
                      )}
                      {deadlinesOpen &&
                        plain.map((assignment) => (
                          <button
                            key={assignment.id}
                            type="button"
                            onClick={() => router.push(`/assignments/${assignment.id}`)}
                            className="rounded-xl bg-violet-50 dark:bg-violet-500/10 p-4 text-left"
                          >
                            <p className="text-xs font-bold text-violet-500 dark:text-violet-400">과제 마감</p>
                            <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                              {assignment.courseName ? `[${assignment.courseName}] ` : ""}
                              {assignment.title}
                            </p>
                            <p className="mt-1 text-sm text-violet-600/80 dark:text-violet-300/80">
                              {assignment.dueTime ?? "23:59"}까지
                            </p>
                          </button>
                        ))}
                    </div>
                  );
                })()}
                <DayAgenda
                  deletedItems={deletedBlocks.filter((block) => toDateOnly(block.startsAt) === displayedDate)}
                  restoringIds={restoringIds}
                  onUndo={undo}
                  items={dayItems.filter(
                    (item) => !(item.tone === "study" && item.assignmentId && item.calendarImportId)
                  )}
                  onSelectBlock={handleSelectBlock}
                />
                {(() => {
                  // tone==='personal'인 것만 — 이미 과제로 등록돼 study로 바뀐 블록에 옛 표시가
                  // 남아있어도(버그로 다시 생기지 않게 이미 막아뒀지만, 안전장치로 한 번 더) 중복
                  // 배너가 뜨지 않게 한다.
                  const duplicateBlock = dayItems.find(
                    (item) => item.tone === "personal" && item.possibleDuplicateOfAssignmentId
                  );
                  if (!duplicateBlock) return null;
                  return (
                    <DuplicateBanner
                      importedText={scheduleBlockDisplayTitle(duplicateBlock)}
                      assignmentText={duplicateBlock.possibleDuplicateAssignmentTitle ?? "등록된 과제"}
                      onConfirmDuplicate={() => handleConfirmDuplicate(duplicateBlock.id)}
                      onDismiss={() => handleDismissDuplicate(duplicateBlock.id)}
                    />
                  );
                })()}
                {(() => {
                  const conflict = findConflict(dayItems, dismissedConflicts);
                  if (!conflict || dismissedConflict) return null;
                  return (
                    <ConflictBanner
                      newEventText={`${scheduleBlockDisplayTitle(conflict.otherBlock)} ${toTimeRangeLabel(conflict.otherBlock.startsAt, conflict.otherBlock.endsAt)}`}
                      conflictText={`${scheduleBlockDisplayTitle(conflict.studyBlock)} (${toTimeRangeLabel(conflict.studyBlock.startsAt, conflict.studyBlock.endsAt)})`}
                      aiSuggestion="빈 시간에 다시 배치할 수 있어요"
                      onCancel={() => handleDismissConflict(conflict.studyBlock, conflict.otherBlock)}
                      onConfirm={() =>
                        router.push(`${REBALANCE_ROUTE}?blockId=${conflict.studyBlock.id}`)
                      }
                    />
                  );
                })()}
              </>
            )}
          </div>
        )}

        {view === "week" && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={goToPrevWeek}
                aria-label="이전 주"
                className="p-1 text-slate-400 dark:text-slate-500"
              >
                <ChevronLeftIcon className="h-4 w-4" />
              </button>
              <p className="text-base font-bold text-slate-900 dark:text-slate-50">{weekRangeLabel}</p>
              <button
                type="button"
                onClick={goToNextWeek}
                aria-label="다음 주"
                className="p-1 text-slate-400 dark:text-slate-500"
              >
                <ChevronRightIcon className="h-4 w-4" />
              </button>
            </div>

            {weekBlocks === null ? (
              <div className="flex justify-center py-16">
                <Spinner />
              </div>
            ) : (
              <WeekGrid
                deletedBlocks={deletedBlocks.filter((block) => weekDaysForView.some((day) => day.dateIso === toDateOnly(block.startsAt)))}
                restoringIds={restoringIds}
                onUndo={undo}
                weekDays={weekDaysForView}
                blocks={weekBlocks}
                courseColorIndexById={courseColorIndexById}
                courseDeadlines={weekCourseDeadlines}
                onSelectBlock={handleSelectBlock}
              />
            )}
          </div>
        )}

        {view === "month" &&
          (monthWeeks === null ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <MonthCalendar
              monthLabel={monthLabel}
              weeks={monthWeeks}
              legend={CALENDAR_LEGEND}
              onPrevMonth={goToPrevMonth}
              onNextMonth={goToNextMonth}
              canGoPrev={canGoPrev}
              canGoNext={canGoNext}
            />
          ))}
        {(view !== "day" || dayItems === null) && deletedBlocks.filter((block) => {
          const date = toDateOnly(block.startsAt);
          return view === "day" ? date === displayedDate
            : view === "week" ? weekDaysForView.some((day) => day.dateIso === date)
            : date.startsWith(`${displayedYear}-${String(displayedMonth).padStart(2, "0")}`);
        }).map((block) => <DeletedScheduleCard key={block.id} block={block}
          restoring={restoringIds.has(block.deletionId)} onUndo={undo} />)}
      </div>
    </div>
  );
}
