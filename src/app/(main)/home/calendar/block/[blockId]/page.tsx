"use client";

import { useShowPlacementReasons } from "@/hooks/useShowPlacementReasons";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, TrashIcon, SparkleIcon, PencilIcon, CheckIcon } from "@/components/ui/icons";
import { TimeSelect } from "@/components/ui/TimeSelect";
import { Spinner } from "@/components/ui/Spinner";
import { HelpText } from "@/components/ui/HelpText";
import { WeekSlotPicker } from "@/components/features/schedule/WeekSlotPicker";
import { TONE_SUBTITLES } from "@/components/features/schedule/toneStyles";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { DateEditableField } from "@/components/features/syllabus/DateEditableField";
import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";
import { formatKoreanDateWithWeekday } from "@/lib/syllabus/formatCourse";
import { createClient } from "@/lib/supabase/client";
import {
  loadScheduleBlockById,
  loadScheduleBlocks,
  moveScheduleBlock,
  setScheduleBlockLocked,
  updateScheduleBlockTitle,
  updateScheduleBlockCourse,
  deleteScheduleBlockById,
  completeScheduleBlockWithoutFocus,
  type UiScheduleBlock,
} from "@/lib/supabase/scheduleBlocks";
import { learnCalendarImportCourseMapping } from "@/lib/supabase/calendarImportCourseMappings";
import { splitScheduleBlock } from "@/lib/supabase/manualPlacement";
import { importedEventDeadline } from "@/lib/scheduling/syncCalendarImport";
import { guessImportRegisterKind, IMPORT_REGISTER_LABELS, type ImportRegisterKind } from "@/lib/scheduling/importExamGuess";
import {
  loadImportedEventExamKind,
  registerImportedEventAsExam,
  type ImportExamKind,
} from "@/lib/supabase/calendarImports";
import { loadSemester, type SemesterInput } from "@/lib/supabase/semesters";
import { useCalendarUndo } from "@/components/features/schedule/CalendarUndoProvider";
import {
  recurringSeriesForBlock,
  deleteRecurringOccurrence,
  deleteRecurringSeries,
} from "@/lib/supabase/recurringEventExceptions";
import {
  loadAssignmentById,
  updateAssignmentById,
  createAssignmentForScheduleBlock,
  moveAssignmentToCourse,
  loadCourseSummaries,
  type SavedCourseSummary,
} from "@/lib/supabase/courses";
import {
  toDateLabel,
  toDateOnly,
  toTimeRangeLabel,
  toMinutes,
  weekdayLabel,
  buildCurrentWeek,
  addMinutesToIso,
  scheduleBlockDisplayTitle,
} from "@/lib/scheduling/format";

// 통째로 하나였던 시간을 count개로 나눌 때 각 세션 길이(분) — 5분 단위로 반올림하고,
// 나머지는 마지막 세션에 몰아줘서 합계가 원래 시간과 정확히 같게 맞춘다.
function splitDurations(totalMinutes: number, count: number): number[] {
  const base = Math.max(5, Math.round(totalMinutes / count / 5) * 5);
  const durations = Array.from({ length: count }, () => base);
  const remainder = totalMinutes - base * count;
  durations[durations.length - 1] = Math.max(5, durations[durations.length - 1] + remainder);
  return durations;
}

const SPLIT_COUNT_OPTIONS = [2, 3, 4];

// `/home/calendar/block/[blockId]` — 캘린더에서 일정 하나를 탭했을 때: 시간 바꾸기/삭제.
// AI가 배치한 이유를 보여주는 온보딩 전용 화면(`/semester/schedule-preview/[blockId]`)과는 달리,
// 어떤 톤(class/study/personal/routine)의 일정이든 여기로 들어올 수 있다.
const CALENDAR_ROUTE = "/home/calendar";

const REASON_TONE_CLASS: Record<string, string> = {
  마감: "bg-rose-50 dark:bg-rose-500/10 text-rose-500 dark:text-rose-400",
  중요도: "bg-sky-50 dark:bg-sky-500/10 text-sky-500 dark:text-sky-400",
  빈시간: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
};

export default function ScheduleBlockDetailPage({
  params,
}: {
  params: Promise<{ blockId: string }>;
}) {
  const router = useRouter();
  const calendarUndo = useCalendarUndo();
  // 배치 이유 표시 여부 — 지금은 모두에게 보여준다(A/B 실험은 접음, useShowPlacementReasons 참고).
  const showReasons = useShowPlacementReasons();
  const { blockId } = use(params);

  const [block, setBlock] = useState<UiScheduleBlock | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteScope, setDeleteScope] = useState<"occurrence" | "series">("occurrence");
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingLock, setSavingLock] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  // 화면을 연 시각 — 이미 시작한(지난) 공부에만 "완료" 버튼을 보여줄 때 쓴다.
  const [openedAt] = useState(() => Date.now());
  const recurringSeries = block ? recurringSeriesForBlock(block) : null;

  // 이 일정에 연결된 과제(quickadd "과목 관련"으로 만든 경우 assignment_id가 붙어 있다) — 있으면
  // 시간뿐 아니라 과제 이름·마감일·마감 시각도 이 화면에서 바로 고칠 수 있게 한다.
  const [linkedAssignment, setLinkedAssignment] = useState<AssignmentInput | null>(null);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);

  // 연결된 과제의 이름·마감일·마감시각이나 과목 지정을 바꿀 때 — "수정하기"를 눌러야만 고칠 수
  // 있고, "저장하기"를 눌러야만 실제로 반영된다 (건드리자마자 바로 저장되던 걸 과목 상세 화면과
  // 같은 패턴으로 통일했다).
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [draftAssignment, setDraftAssignment] = useState<AssignmentInput | null>(null);
  const [draftCourseId, setDraftCourseId] = useState("");

  // 연결된 과제가 아직 없는 study 일정(과목을 안 고르고 만든 옛날 일정 등)을 "지금이라도" 과제로
  // 등록할 때 쓰는 과목 선택 — 이미 course_id가 있으면 고를 필요 없이 바로 등록 버튼만 보여준다.
  const [linkCourses, setLinkCourses] = useState<SavedCourseSummary[] | null>(null);
  const [linkCourseId, setLinkCourseId] = useState("");
  const [isLinkingAssignment, setIsLinkingAssignment] = useState(false);
  // 가져온 하루 종일 일정을 과제로 등록할 때 고르는 마감 시각(시각을 알 수 없어서 묻는다).
  const [linkDueTime, setLinkDueTime] = useState("23:59");
  // 가져온 일정은 과제 말고 그 과목의 중간·기말고사로도 등록할 수 있다 — 고르기 전엔 제목의 시험 단어로 기본값을 정한다.
  const [linkRegisterKind, setLinkRegisterKind] = useState<ImportRegisterKind | null>(null);
  const [linkSemester, setLinkSemester] = useState<SemesterInput | null>(null);
  const [registeredExamKind, setRegisteredExamKind] = useState<ImportExamKind | null>(null);
  const [linkExamConflict, setLinkExamConflict] = useState<{ existingDate: string; dateIso: string } | null>(null);

  // "시간 바꾸기" 모드
  const [isMoving, setIsMoving] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const [weekBlocks, setWeekBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [weekLoadError, setWeekLoadError] = useState<string | null>(null);
  const [newStartsAt, setNewStartsAt] = useState<string | null>(null);
  const [isSavingMove, setIsSavingMove] = useState(false);

  // "나눠서 하기" 모드 — 1) 몇 개로 나눌지 고르고 2) 세션마다 시간을 하나씩 고른다.
  const [isSplitting, setIsSplitting] = useState(false);
  const [splitStep, setSplitStep] = useState<"count" | "pick">("count");
  const [splitCount, setSplitCount] = useState(2);
  const [splitDurationsList, setSplitDurationsList] = useState<number[]>([]);
  const [splitPicks, setSplitPicks] = useState<string[]>([]);
  const [splitWeekOffset, setSplitWeekOffset] = useState(0);
  const [splitWeekBlocks, setSplitWeekBlocks] = useState<UiScheduleBlock[] | null>(null);
  const [splitWeekLoadError, setSplitWeekLoadError] = useState<string | null>(null);
  const [isSavingSplit, setIsSavingSplit] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const result = await loadScheduleBlockById(supabase, blockId);
        if (!cancelled) {
          if (!result) setLoadError("일정을 찾을 수 없어요.");
          else setBlock(result);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "일정을 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [blockId]);

  useEffect(() => {
    if (!block?.assignmentId) return;
    let cancelled = false;

    async function loadLinkedAssignment(assignmentId: string) {
      try {
        const supabase = createClient();
        const result = await loadAssignmentById(supabase, assignmentId);
        if (!cancelled) setLinkedAssignment(result);
      } catch (error) {
        if (!cancelled) {
          setAssignmentError(error instanceof Error ? error.message : "과제 정보를 불러오지 못했어요.");
        }
      }
    }

    loadLinkedAssignment(block.assignmentId);
    return () => {
      cancelled = true;
    };
  }, [block?.assignmentId]);

  async function handleAssignmentChange(next: AssignmentInput) {
    if (!block?.assignmentId) return;
    setLinkedAssignment(next);
    setAssignmentError(null);
    try {
      const supabase = createClient();
      await updateAssignmentById(supabase, block.assignmentId, next);
      // schedule_blocks.title엔 [과목명]을 안 붙이고 순수 제목만 저장한다 — 캘린더에 보여줄 때
      // courseName과 합쳐서 즉석으로 만드니, 여기선 과제 제목이 바뀐 것만 그대로 반영하면 된다.
      if (next.title !== block.title) {
        await updateScheduleBlockTitle(supabase, block.id, next.title);
        setBlock((current) => (current ? { ...current, title: next.title } : current));
      }
    } catch (error) {
      setAssignmentError(error instanceof Error ? error.message : "저장하지 못했어요.");
    }
  }

  // study 일정이면 과목 목록을 불러온다 — 연결된 과제가 없으면 지금이라도 등록할 때, 이미 연결돼
  // 있으면 "잘못 고른 과목을 다시 고를 때" 드롭다운을 채우는 데 둘 다 같은 목록을 쓴다.
  // personal(가져온 캘린더) 일정도 "이건 이 과목 거야" 하고 과목을 지정할 수 있게 같은 목록을 쓴다.
  useEffect(() => {
    if (!block || (block.tone !== "study" && block.tone !== "personal")) return;
    let cancelled = false;

    (async () => {
      try {
        const supabase = createClient();
        const result = await loadCourseSummaries(supabase);
        if (!cancelled) setLinkCourses(result);
      } catch {
        if (!cancelled) setLinkCourses([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [block]);

  const isAllDayImport =
    block !== null && Boolean(block.calendarImportId) && importedEventDeadline(block.startsAt, block.endsAt).isAllDay;

  // 가져온 일정이면 학기 기간(시험 기본값용)과 "이미 시험으로 등록됐는지"를 불러온다.
  useEffect(() => {
    if (!block || !block.calendarImportId || block.tone !== "personal") return;
    let cancelled = false;
    const supabase = createClient();
    loadSemester(supabase)
      .then((loaded) => {
        if (!cancelled) setLinkSemester(loaded);
      })
      .catch(() => {});
    if (block.courseId) {
      loadImportedEventExamKind(supabase, { courseId: block.courseId, startsAt: block.startsAt })
        .then((kind) => {
          if (!cancelled) setRegisteredExamKind(kind);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [block]);

  const registerKind: ImportRegisterKind =
    block && block.calendarImportId
      ? linkRegisterKind ?? guessImportRegisterKind(block.title, toDateOnly(block.startsAt), linkSemester)
      : "assignment";

  // 드롭다운에서 고른 대로 — 과제는 원래대로, 시험은 그 과목의 중간·기말고사 날짜로(일정은 캘린더에 그대로 남는다).
  async function handleRegisterImported(overwrite = false) {
    if (!block) return;
    if (registerKind === "assignment") {
      await handleLinkAssignment();
      return;
    }
    const courseId = block.courseId ?? linkCourseId;
    if (!courseId) return;
    setIsLinkingAssignment(true);
    setAssignmentError(null);
    try {
      const result = await registerImportedEventAsExam(createClient(), {
        blockId: block.id,
        courseId,
        kind: registerKind,
        overwrite,
      });
      if (result.status === "conflict") {
        setLinkExamConflict({ existingDate: result.existingDate, dateIso: result.dateIso });
        return;
      }
      setLinkExamConflict(null);
      const courseName = block.courseName ?? (linkCourses ?? []).find((entry) => entry.id === courseId)?.name ?? null;
      setBlock((current) => (current ? { ...current, courseId, courseName: courseName ?? current.courseName } : current));
      setRegisteredExamKind(registerKind);
    } catch (error) {
      setAssignmentError(error instanceof Error ? error.message : "시험으로 등록하지 못했어요.");
    } finally {
      setIsLinkingAssignment(false);
    }
  }

  async function handleLinkAssignment() {
    if (!block) return;
    const courseId = block.courseId ?? linkCourseId;
    if (!courseId) return;

    setIsLinkingAssignment(true);
    setAssignmentError(null);
    try {
      const supabase = createClient();
      const created = await createAssignmentForScheduleBlock(supabase, {
        blockId: block.id,
        courseId,
        title: block.title,
        // 하루 종일 일정은 끝이 다음 날 0시라 마감 날짜는 그 전날(마지막 날)로, 시각은 사용자가 고른 값으로.
        ...(isAllDayImport
          ? { dueDate: importedEventDeadline(block.startsAt, block.endsAt).dueDate, dueTime: linkDueTime }
          : { dueDate: toDateOnly(block.startsAt) }),
      });
      // 가져온 일정은 이제 과제(마감)가 되고 캘린더에서 사라진다 — 바로 그 과제의 공부 시간을 잡으러 간다(2026-12-02).
      if (block.calendarImportId) {
        router.replace(`/assignments/${created.id}/place`);
        return;
      }
      const courseName =
        block.courseName ?? (linkCourses ?? []).find((entry) => entry.id === courseId)?.name ?? null;
      setBlock((current) =>
        current
          ? {
              ...current,
              tone: "study",
              courseId,
              assignmentId: created.id,
              courseName: courseName ?? current.courseName,
            }
          : current
      );
      setLinkedAssignment({ title: created.title, dueDate: created.dueDate, dueTime: created.dueTime });
    } catch (error) {
      setAssignmentError(error instanceof Error ? error.message : "과제로 등록하지 못했어요.");
    } finally {
      setIsLinkingAssignment(false);
    }
  }

  // 이미 과제가 연결된 일정이라도 "잘못된 과목을 골랐다" 싶으면 과목을 다시 고를 수 있게 한다 —
  // assignments.course_id(실제 FK)와 schedule_blocks.course_id를 새 과목으로 옮긴다. 캘린더 제목의
  // [과목명]은 courseName에서 즉석으로 계산되니 따로 안 고쳐도 다음에 볼 때 바로 새 과목으로 보인다.
  async function handleCourseReassign(newCourseId: string) {
    if (!block || !block.assignmentId || !newCourseId || newCourseId === block.courseId) return;

    setAssignmentError(null);
    try {
      const supabase = createClient();
      await moveAssignmentToCourse(supabase, {
        assignmentId: block.assignmentId,
        courseId: newCourseId,
      });
      const newCourseName = (linkCourses ?? []).find((entry) => entry.id === newCourseId)?.name ?? null;
      setBlock((current) =>
        current
          ? { ...current, courseId: newCourseId, courseName: newCourseName ?? current.courseName }
          : current
      );
    } catch (error) {
      setAssignmentError(error instanceof Error ? error.message : "과목을 바꾸지 못했어요.");
    }
  }

  // 가져온(personal) 일정에 과목을 지정/변경/해제할 때 쓴다. 과제로 등록하는 게 아니라서
  // assignments 테이블은 건드리지 않고 schedule_blocks.course_id만 바꾼다. 이 일정이 KLMS 같은
  // 곳에서 받은 분류 코드(externalCategory)를 갖고 있으면, "이 코드 = 이 과목"으로 기억해둬서
  // 다음부터는 같은 코드의 일정이 자동으로 이 과목으로 분류되게 한다.
  async function handleAssignCourseToImportedBlock(courseId: string) {
    if (!block) return;
    const nextCourseId = courseId === "" ? null : courseId;

    setAssignmentError(null);
    try {
      const supabase = createClient();
      await updateScheduleBlockCourse(supabase, block.id, nextCourseId);
      if (nextCourseId && block.externalCategory) {
        await learnCalendarImportCourseMapping(supabase, {
          externalCategory: block.externalCategory,
          courseId: nextCourseId,
        });
      }
      const newCourseName = nextCourseId
        ? (linkCourses ?? []).find((entry) => entry.id === nextCourseId)?.name
        : undefined;
      setBlock((current) =>
        current ? { ...current, courseId: nextCourseId, courseName: newCourseName } : current
      );
    } catch (error) {
      setAssignmentError(error instanceof Error ? error.message : "과목을 지정하지 못했어요.");
    }
  }

  function startEditingDetails() {
    if (!block) return;
    setDraftAssignment(linkedAssignment);
    setDraftCourseId(block.courseId ?? "");
    setIsEditingDetails(true);
  }

  async function handleSaveDetails() {
    if (!block) return;
    setIsSavingDetails(true);
    setAssignmentError(null);
    try {
      if (block.tone === "study" && linkedAssignment && draftAssignment) {
        await handleAssignmentChange(draftAssignment);
        if (draftCourseId) await handleCourseReassign(draftCourseId);
      } else if (block.tone === "personal") {
        await handleAssignCourseToImportedBlock(draftCourseId);
      }
    } finally {
      setIsSavingDetails(false);
      setIsEditingDetails(false);
    }
  }

  async function loadWeekBlocks(offset: number) {
    setWeekLoadError(null);
    try {
      const supabase = createClient();
      const days = buildCurrentWeek(offset);
      const result = await loadScheduleBlocks(supabase, {
        from: days[0].dateIso,
        to: days[days.length - 1].dateIso,
      });
      setWeekBlocks(result.filter((item) => item.id !== blockId));
    } catch (error) {
      setWeekLoadError(error instanceof Error ? error.message : "일정을 불러오지 못했어요.");
    }
  }

  function startMoving() {
    setIsMoving(true);
    setNewStartsAt(null);
    setWeekOffset(0);
    setWeekBlocks(null);
    loadWeekBlocks(0);
  }

  function changeWeek(delta: number) {
    const next = weekOffset + delta;
    setWeekOffset(next);
    setNewStartsAt(null);
    setWeekBlocks(null);
    loadWeekBlocks(next);
  }

  async function handleConfirmMove() {
    if (!block || !newStartsAt) return;
    const durationMinutes = toMinutes(block.startsAt, block.endsAt);

    setIsSavingMove(true);
    setActionError(null);
    try {
      const supabase = createClient();
      const newEndsAt = addMinutesToIso(newStartsAt, durationMinutes);
      await moveScheduleBlock(supabase, block.id, { startsAt: newStartsAt, endsAt: newEndsAt });
      router.push(CALENDAR_ROUTE);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "저장하지 못했어요.");
      setIsSavingMove(false);
    }
  }

  // 스노티를 안 켜고 따로 공부했을 때 — 지난 공부 일정을 계획한 시간만큼 한 걸로 완료 처리한다.
  async function handleCompleteWithoutFocus() {
    if (!block) return;
    setIsCompleting(true);
    setActionError(null);
    try {
      await completeScheduleBlockWithoutFocus(createClient(), block.id);
      setBlock((current) => (current ? { ...current, status: "completed" } : current));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "완료로 표시하지 못했어요.");
    } finally {
      setIsCompleting(false);
    }
  }

  async function handleDelete() {
    if (!block || isDeleting) return;
    setIsDeleting(true);
    setActionError(null);
    try {
      const supabase = createClient();
      if (recurringSeries) {
        if (deleteScope === "occurrence") {
          calendarUndo.remember(await deleteRecurringOccurrence(supabase, block));
        } else {
          await deleteRecurringSeries(supabase, block);
          calendarUndo.forgetSeries(block);
        }
      } else {
        await deleteScheduleBlockById(supabase, block.id);
      }
      router.push(`${CALENDAR_ROUTE}?date=${toDateOnly(block.startsAt)}`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "삭제하지 못했어요.");
      setIsDeleting(false);
    }
  }

  async function loadSplitWeekBlocks(offset: number) {
    setSplitWeekLoadError(null);
    try {
      const supabase = createClient();
      const days = buildCurrentWeek(offset);
      const result = await loadScheduleBlocks(supabase, {
        from: days[0].dateIso,
        to: days[days.length - 1].dateIso,
      });
      setSplitWeekBlocks(result.filter((item) => item.id !== blockId));
    } catch (error) {
      setSplitWeekLoadError(error instanceof Error ? error.message : "일정을 불러오지 못했어요.");
    }
  }

  function startSplitting() {
    setIsSplitting(true);
    setSplitStep("count");
    setSplitCount(2);
    setSplitPicks([]);
    setSplitDurationsList([]);
  }

  function confirmSplitCount() {
    if (!block) return;
    const total = toMinutes(block.startsAt, block.endsAt);
    setSplitDurationsList(splitDurations(total, splitCount));
    setSplitPicks([]);
    setSplitStep("pick");
    setSplitWeekOffset(0);
    setSplitWeekBlocks(null);
    loadSplitWeekBlocks(0);
  }

  function changeSplitWeek(delta: number) {
    const next = splitWeekOffset + delta;
    setSplitWeekOffset(next);
    setSplitWeekBlocks(null);
    loadSplitWeekBlocks(next);
  }

  function resetSplitPicks() {
    setSplitPicks([]);
  }

  async function handleConfirmSplit() {
    if (!block || splitPicks.length !== splitDurationsList.length) return;

    setIsSavingSplit(true);
    setActionError(null);
    try {
      const supabase = createClient();
      const sessions = splitPicks.map((startsAt, index) => ({
        startsAt,
        endsAt: addMinutesToIso(startsAt, splitDurationsList[index]),
      }));
      await splitScheduleBlock(supabase, { originalBlockId: block.id, sessions });
      router.push(CALENDAR_ROUTE);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "저장하지 못했어요.");
      setIsSavingSplit(false);
    }
  }

  if (!loadError && block === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (isMoving && block) {
    const days = buildCurrentWeek(weekOffset);
    const weekLabel =
      weekOffset === 0
        ? "이번 주"
        : `${days[0].dateIso.slice(5).replace("-", "/")} ~ ${days[days.length - 1].dateIso.slice(5).replace("-", "/")}`;
    const durationMinutes = toMinutes(block.startsAt, block.endsAt);

    return (
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-6">
          <button
            type="button"
            onClick={() => setIsMoving(false)}
            aria-label="뒤로"
            className="text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">시간 바꾸기</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {scheduleBlockDisplayTitle(block)}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
          {weekLoadError && (
            <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {weekLoadError}
            </div>
          )}

          {weekBlocks === null ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
          ) : (
            <WeekSlotPicker
              weekDays={days}
              blocks={weekBlocks}
              durationMinutes={durationMinutes}
              selectedStartsAt={newStartsAt}
              onPick={setNewStartsAt}
              onPrevWeek={() => changeWeek(-1)}
              onNextWeek={() => changeWeek(1)}
              weekLabel={weekLabel}
            />
          )}

          {newStartsAt && (
            <div className="mt-4 rounded-xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-sm text-sky-700 dark:text-sky-300">
              {weekdayLabel(newStartsAt)}요일 {toTimeRangeLabel(newStartsAt, addMinutesToIso(newStartsAt, durationMinutes))}로 옮길게요
            </div>
          )}

          {actionError && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {actionError}
            </div>
          )}
        </div>

        <div className="px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={handleConfirmMove}
            disabled={!newStartsAt || isSavingMove}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isSavingMove ? "저장 중..." : "이 시간으로 옮기기"}
          </button>
        </div>
      </div>
    );
  }

  if (isSplitting && block && splitStep === "count") {
    const total = toMinutes(block.startsAt, block.endsAt);
    return (
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-6">
          <button
            type="button"
            onClick={() => setIsSplitting(false)}
            aria-label="뒤로"
            className="text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">나눠서 하기</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {scheduleBlockDisplayTitle(block)} · 총 {total}분
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
          <p className="text-sm text-slate-500 dark:text-slate-400">몇 번으로 나눌까요?</p>
          <div className="mt-2 flex gap-2">
            {SPLIT_COUNT_OPTIONS.map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setSplitCount(count)}
                className={
                  splitCount === count
                    ? "flex-1 rounded-xl bg-sky-500 py-3 text-sm font-bold text-white"
                    : "flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
                }
              >
                {count}번
              </button>
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-400 dark:text-slate-500">
            한 번에 약 {Math.round(total / splitCount / 5) * 5}분씩, 이어서 시간을 하나씩 고를게요
          </p>
        </div>

        <div className="px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={confirmSplitCount}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
          >
            시간 고르러 가기 →
          </button>
        </div>
      </div>
    );
  }

  if (isSplitting && block && splitStep === "pick") {
    const days = buildCurrentWeek(splitWeekOffset);
    const weekLabel =
      splitWeekOffset === 0
        ? "이번 주"
        : `${days[0].dateIso.slice(5).replace("-", "/")} ~ ${days[days.length - 1].dateIso.slice(5).replace("-", "/")}`;
    const currentIndex = splitPicks.length;
    const isDone = currentIndex >= splitDurationsList.length;
    const currentDuration = splitDurationsList[currentIndex] ?? 0;
    const pseudoPickedBlocks: UiScheduleBlock[] = splitPicks.map((startsAt, index) => ({
      id: `split-pick-${index}`,
      startsAt,
      endsAt: addMinutesToIso(startsAt, splitDurationsList[index]),
      tone: "study",
      title: `${index + 1}차로 고른 시간`,
      isAiPlaced: false,
      status: "scheduled",
    }));

    return (
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 px-4 pt-6">
          <button
            type="button"
            onClick={() => setSplitStep("count")}
            aria-label="뒤로"
            className="text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">나눠서 하기</h1>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {scheduleBlockDisplayTitle(block)} ·{" "}
              {Math.min(currentIndex + 1, splitCount)}/{splitCount}번째{" "}
              {!isDone && `· ${currentDuration}분`}
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
          {splitWeekLoadError && (
            <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {splitWeekLoadError}
            </div>
          )}

          {!isDone &&
            (splitWeekBlocks === null ? (
              <p className="text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
            ) : (
              <WeekSlotPicker
                weekDays={days}
                blocks={[...splitWeekBlocks, ...pseudoPickedBlocks]}
                durationMinutes={currentDuration}
                selectedStartsAt={null}
                onPick={(startsAt) => setSplitPicks((current) => [...current, startsAt])}
                onPrevWeek={() => changeSplitWeek(-1)}
                onNextWeek={() => changeSplitWeek(1)}
                weekLabel={weekLabel}
              />
            ))}

          {splitPicks.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              {splitPicks.map((startsAt, index) => (
                <div
                  key={startsAt}
                  className="rounded-xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-sm text-sky-700 dark:text-sky-300"
                >
                  {index + 1}차 · {weekdayLabel(startsAt)}요일{" "}
                  {toTimeRangeLabel(startsAt, addMinutesToIso(startsAt, splitDurationsList[index]))}
                </div>
              ))}
              <button
                type="button"
                onClick={resetSplitPicks}
                className="w-fit text-xs font-semibold text-slate-400 dark:text-slate-500 underline"
              >
                처음부터 다시 고르기
              </button>
            </div>
          )}

          {actionError && (
            <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
              {actionError}
            </div>
          )}
        </div>

        {isDone && (
          <div className="px-4 pb-8 pt-4">
            <button
              type="button"
              onClick={handleConfirmSplit}
              disabled={isSavingSplit}
              className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
            >
              {isSavingSplit ? "저장 중..." : "이대로 나누기"}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-6">
        <button
          type="button"
          onClick={() => router.push(CALENDAR_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <h1 className="flex-1 text-xl font-bold text-slate-900 dark:text-slate-50">
          {block ? scheduleBlockDisplayTitle(block) : "일정 상세"}
        </h1>
        {block &&
          ((block.tone === "study" && Boolean(linkedAssignment)) || block.tone === "personal") &&
          (isEditingDetails ? (
            <button
              type="button"
              onClick={handleSaveDetails}
              disabled={isSavingDetails}
              className="flex shrink-0 items-center gap-1 text-sm font-bold text-sky-500 dark:text-sky-400 disabled:opacity-60"
            >
              <CheckIcon className="h-4 w-4" />
              {isSavingDetails ? "저장 중..." : "저장하기"}
            </button>
          ) : (
            <button
              type="button"
              onClick={startEditingDetails}
              className="flex shrink-0 items-center gap-1 text-sm font-semibold text-slate-500 dark:text-slate-400"
            >
              <PencilIcon className="h-4 w-4" />
              수정하기
            </button>
          ))}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {block && (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl bg-sky-50 dark:bg-sky-500/10 p-5">
              <p className="text-xs font-bold text-sky-500 dark:text-sky-400">{TONE_SUBTITLES[block.tone]}</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                {scheduleBlockDisplayTitle(block)}
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {toDateLabel(block.startsAt)} · {toTimeRangeLabel(block.startsAt, block.endsAt)}
              </p>
              {block.tone === "study" && block.status === "completed" && (
                <p className="mt-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">완료한 공부예요</p>
              )}
            </div>

            {block.tone === "study" && block.status !== "completed" && Date.parse(block.startsAt) <= openedAt && (
              <div className="flex items-center gap-3 rounded-xl border border-slate-100 p-4 dark:border-slate-800">
                <p className="flex-1 text-sm text-slate-600 dark:text-slate-300">
                  스노티 없이 따로 공부했다면 완료로 표시해주세요
                </p>
                <button
                  type="button"
                  onClick={handleCompleteWithoutFocus}
                  disabled={isCompleting}
                  className="shrink-0 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
                >
                  {isCompleting ? "저장 중..." : "완료"}
                </button>
              </div>
            )}

            {block.examKind && block.isAiPlaced && <label className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={block.isLocked ?? false} disabled={savingLock} onChange={async (event) => {
                const locked = event.target.checked;
                setSavingLock(true); setActionError(null);
                try {
                  await setScheduleBlockLocked(createClient(), block.id, locked);
                  setBlock((current) => current ? { ...current, isLocked: locked } : current);
                } catch (error) { setActionError(error instanceof Error ? error.message : "잠금 상태를 저장하지 못했어요."); }
                finally { setSavingLock(false); }
              }} />
              이 일정 고정 · AI 재계산에서 제외
            </label>}

            {showReasons && block.tone === "study" && block.reasons && block.reasons.length > 0 && (
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
                  <SparkleIcon className="h-4 w-4 text-sky-400" />
                  AI가 이렇게 배치했어요
                </p>
                <div className="mt-3 flex flex-col gap-3">
                  {block.reasons.map((reason, index) => (
                    <div
                      key={`${reason.tag}-${index}`}
                      className="flex items-center gap-3 rounded-xl border border-slate-100 dark:border-slate-800 p-4"
                    >
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                          REASON_TONE_CLASS[reason.tag] ?? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {reason.tag}
                      </span>
                      <span className="text-sm text-slate-700 dark:text-slate-200">{reason.description}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(block.tone === "study" || block.tone === "personal") &&
              !block.assignmentId &&
              !linkedAssignment &&
              block.possibleDuplicateOfAssignmentId && (
                <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4">
                  <p className="text-sm text-amber-700 dark:text-amber-300">
                    이미 있는 과제와 같을 수 있어요. 캘린더 화면의 안내에서 먼저 확인해 주세요.
                  </p>
                </div>
              )}

            {(block.tone === "study" || block.tone === "personal") &&
              !block.assignmentId &&
              !linkedAssignment &&
              !block.possibleDuplicateOfAssignmentId &&
              !registeredExamKind && (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4">
                {/* 설명이 길어 눈이 피로하다는 피드백 — 한 줄만 보이고 자세한 건 ⓘ 안에. */}
                <HelpText
                  className=""
                  text={
                    block.calendarImportId
                      ? "과제나 시험으로 등록할 수 있어요"
                      : block.tone === "personal"
                        ? "과제로 등록할 수 있어요"
                        : "아직 연결된 과제가 없어요"
                  }
                  more={
                    block.tone === "personal"
                      ? "등록하면 다가오는 과제 목록에도 뜨고, 마감일도 여기서 바로 고칠 수 있어요."
                      : "과제로 등록하면 마감일도 여기서 바로 고칠 수 있어요."
                  }
                />
                {!block.courseId && (
                  <>
                    {linkCourses !== null && linkCourses.length === 0 ? (
                      <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">
                        등록된 과목이 없어요. 학기 탭에서 먼저 과목을 추가해주세요.
                      </p>
                    ) : (
                      <select
                        value={linkCourseId}
                        onChange={(event) => setLinkCourseId(event.target.value)}
                        className="mt-2 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                      >
                        <option value="">과목 선택</option>
                        {(linkCourses ?? []).map((course) => (
                          <option key={course.id} value={course.id}>
                            {course.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </>
                )}
                {block.calendarImportId && (
                  <select
                    aria-label="무엇으로 등록할지"
                    value={registerKind}
                    onChange={(event) => {
                      setLinkRegisterKind(event.target.value as ImportRegisterKind);
                      setLinkExamConflict(null);
                    }}
                    className="mt-2 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                  >
                    {(Object.keys(IMPORT_REGISTER_LABELS) as ImportRegisterKind[]).map((kind) => (
                      <option key={kind} value={kind}>
                        {IMPORT_REGISTER_LABELS[kind]}
                      </option>
                    ))}
                  </select>
                )}
                {linkExamConflict && (
                  <div className="mt-2 flex flex-col gap-2 rounded-xl bg-amber-50 p-3 dark:bg-amber-500/10">
                    <p className="text-sm text-amber-800 dark:text-amber-200">
                      이미 {registerKind === "midterm" ? "중간고사" : "기말고사"} 날짜({formatKoreanDateWithWeekday(linkExamConflict.existingDate)})가 있어요.{" "}
                      {formatKoreanDateWithWeekday(linkExamConflict.dateIso)}로 바꿀까요?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setLinkExamConflict(null)}
                        className="flex-1 rounded-lg border border-amber-200 py-2 text-sm font-semibold text-amber-700 dark:border-amber-500/30 dark:text-amber-300"
                      >
                        그대로 두기
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegisterImported(true)}
                        disabled={isLinkingAssignment}
                        className="flex-1 rounded-lg bg-amber-500 py-2 text-sm font-bold text-white disabled:opacity-60"
                      >
                        바꾸기
                      </button>
                    </div>
                  </div>
                )}
                {isAllDayImport && registerKind === "assignment" && (
                  <div className="mt-2 flex items-center justify-between rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                    <span className="text-sm text-slate-500 dark:text-slate-400">하루 종일 일정이에요 · 마감 시각</span>
                    <TimeSelect value={linkDueTime} onChange={setLinkDueTime} />
                  </div>
                )}
                {assignmentError && (
                  <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{assignmentError}</p>
                )}
                <button
                  type="button"
                  onClick={() => handleRegisterImported()}
                  disabled={isLinkingAssignment || (!block.courseId && !linkCourseId)}
                  className="mt-3 w-full rounded-xl bg-sky-500 py-3 text-sm font-bold text-white disabled:opacity-60"
                >
                  {isLinkingAssignment ? "등록 중..." : `${IMPORT_REGISTER_LABELS[registerKind]}하기`}
                </button>
              </div>
            )}

            {block.calendarImportId && registeredExamKind && (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {block.courseName ? `${block.courseName} ` : ""}
                  {registeredExamKind === "midterm" ? "중간고사" : "기말고사"}로 등록된 일정이에요
                </p>
              </div>
            )}

            {block.tone === "study" && linkedAssignment && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">연결된 과제</p>
                {linkCourses && linkCourses.length > 0 && (
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <span className="text-sm text-slate-400 dark:text-slate-500">과목</span>
                    {isEditingDetails ? (
                      <select
                        value={draftCourseId}
                        onChange={(event) => setDraftCourseId(event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-base font-bold text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                      >
                        {linkCourses.map((course) => (
                          <option key={course.id} value={course.id}>
                            {course.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                        {block.courseName ?? "미지정"}
                      </p>
                    )}
                  </div>
                )}
                {isEditingDetails ? (
                  <EditableField
                    label="과제 이름"
                    value={draftAssignment?.title ?? ""}
                    onChange={(next) =>
                      setDraftAssignment((current) => (current ? { ...current, title: next } : current))
                    }
                    alwaysEditing
                  />
                ) : (
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <span className="text-sm text-slate-400 dark:text-slate-500">과제 이름</span>
                    <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                      {linkedAssignment.title}
                    </p>
                  </div>
                )}
                {isEditingDetails ? (
                  <DateEditableField
                    label="마감일"
                    value={draftAssignment?.dueDate ?? null}
                    onChange={(next) =>
                      setDraftAssignment((current) =>
                        current ? { ...current, dueDate: next, dueTime: next ? current.dueTime : null } : current
                      )
                    }
                    alwaysEditing
                  />
                ) : (
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <span className="text-sm text-slate-400 dark:text-slate-500">마감일</span>
                    <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                      {formatKoreanDateWithWeekday(linkedAssignment.dueDate)}
                    </p>
                  </div>
                )}
                {isEditingDetails
                  ? draftAssignment?.dueDate && (
                      <div className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <span className="text-sm text-slate-400 dark:text-slate-500">마감 시각</span>
                        <TimeSelect
                          value={draftAssignment.dueTime ?? "23:59"}
                          onChange={(next) =>
                            setDraftAssignment((current) => (current ? { ...current, dueTime: next } : current))
                          }
                        />
                      </div>
                    )
                  : linkedAssignment.dueDate && (
                      <div className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <span className="text-sm text-slate-400 dark:text-slate-500">마감 시각</span>
                        <span className="text-base font-bold text-slate-900 dark:text-slate-50">
                          {linkedAssignment.dueTime ?? "23:59"}
                        </span>
                      </div>
                    )}
                {assignmentError && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                    {assignmentError}
                  </div>
                )}
              </div>
            )}

            {block.tone === "class" && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
                수업 시간은 과목 화면에서 바꿔요
                {block.courseId && (
                  <button
                    type="button"
                    onClick={() => router.push(`/semester/course/${block.courseId}`)}
                    className="mt-2 block font-bold text-amber-800 dark:text-amber-200 underline"
                  >
                    과목 화면으로 →
                  </button>
                )}
              </div>
            )}

            {block.tone === "personal" && (
              <div className="flex flex-col gap-2">
                <HelpText
                  className="px-1"
                  text="다른 캘린더에서 가져온 일정이에요"
                  more="여기서 지우면 다음 동기화 때 다시 넣지 않아요. 대신 '지난번에 지운 일정이에요'로 한 번 물어봐요."
                />
                {linkCourses && linkCourses.length > 0 && (
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <span className="text-sm text-slate-400 dark:text-slate-500">과목 지정 (선택)</span>
                    {isEditingDetails ? (
                      <>
                        <select
                          value={draftCourseId}
                          onChange={(event) => setDraftCourseId(event.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-base font-bold text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
                        >
                          <option value="">지정 안 함</option>
                          {linkCourses.map((course) => (
                            <option key={course.id} value={course.id}>
                              {course.name}
                            </option>
                          ))}
                        </select>
                        {block.externalCategory && (
                          <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
                            같은 분류의 다른 일정도 이 과목으로 정리돼요
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                        {block.courseName ?? "지정 안 함"}
                      </p>
                    )}
                  </div>
                )}
                {assignmentError && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                    {assignmentError}
                  </div>
                )}
              </div>
            )}

            {actionError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                {actionError}
              </div>
            )}

            <div className="flex flex-col gap-2">
              {(block.tone === "study" || block.tone === "routine") && (
                <button
                  type="button"
                  onClick={startMoving}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-3.5 text-sm font-bold text-slate-600 dark:text-slate-300"
                >
                  시간 바꾸기
                </button>
              )}

              {(block.tone === "study" || block.tone === "routine") &&
                toMinutes(block.startsAt, block.endsAt) >= 20 && (
                  <button
                    type="button"
                    onClick={startSplitting}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-3.5 text-sm font-bold text-slate-600 dark:text-slate-300"
                  >
                    나눠서 하기
                  </button>
                )}

              {!confirmingDelete ? (
                <div className={recurringSeries ? "rounded-xl border border-rose-200 p-3 dark:border-rose-500/30" : ""}>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteScope("occurrence");
                    setActionError(null);
                    setConfirmingDelete(true);
                  }}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-3.5 text-sm font-bold text-rose-600 dark:text-rose-400 ${recurringSeries ? "bg-rose-50 dark:bg-rose-500/10" : "border border-rose-200 dark:border-rose-500/30"}`}
                >
                  <TrashIcon className="h-4 w-4" />
                  {recurringSeries ? `${toDateLabel(block.startsAt)} 일정만 삭제` : "일정 삭제"}
                </button>
                {recurringSeries && <>
                  <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">다른 날짜의 반복 일정은 그대로 유지돼요</p>
                  <button type="button" onClick={() => {
                    setDeleteScope("series");
                    setActionError(null);
                    setConfirmingDelete(true);
                  }} className="mt-2 min-h-11 w-full text-xs text-slate-500 underline underline-offset-4 dark:text-slate-400">
                    반복 일정 전체 삭제…
                  </button>
                </>}
                </div>
              ) : (
                <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 p-4">
                  {recurringSeries ? (
                    <>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                        {deleteScope === "occurrence" ? "이 날짜 일정만 삭제" : "반복 일정 전체 삭제"}
                      </p>
                      <p role="status" className="mt-3 text-sm leading-relaxed text-rose-600 dark:text-rose-400">
                        {deleteScope === "occurrence"
                          ? `${toDateOnly(block.startsAt)} (한국 시간)의 ‘${scheduleBlockDisplayTitle(block)}’ 일정을 삭제할까요? 이 날짜의 같은 반복 일정만 삭제되며, 다른 날짜의 일정은 유지돼요.`
                          : `‘${scheduleBlockDisplayTitle(block)}’의 모든 날짜의 반복 일정을 삭제할까요?${recurringSeries.kind === "class" ? " 과목, 과제와 공부 일정은 유지돼요." : ""}`}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-rose-600 dark:text-rose-400">정말 삭제할까요?</p>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      disabled={isDeleting}
                      className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 py-2.5 text-sm font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={isDeleting}
                      className="flex-1 rounded-xl bg-rose-500 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {isDeleting ? "삭제 중..." : recurringSeries ? deleteScope === "occurrence" ? "이 날짜만 삭제" : "전체 삭제" : "삭제하기"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
