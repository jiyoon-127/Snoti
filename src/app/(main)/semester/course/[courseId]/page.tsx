"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { ExamDateField } from "@/components/features/syllabus/ExamDateField";
import { GradeWeightsField } from "@/components/features/syllabus/GradeWeightsField";
import { ClassMeetingsField, lastMeetingDurationMinutes } from "@/components/features/syllabus/ClassMeetingsField";
import { AssignmentsField, type AssignmentInput } from "@/components/features/syllabus/AssignmentsField";
import { AssignmentDuplicateBanner } from "@/components/features/syllabus/AssignmentDuplicateBanner";
import { CourseSemesterField } from "@/components/features/syllabus/CourseSemesterField";
import type { ClassMeeting } from "@/components/features/syllabus/course";
import { ChevronLeftIcon, TrashIcon, PencilIcon, CheckIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import {
  loadCourseDetail,
  updateCourseFields,
  replaceCourseMeetings,
  replaceCourseAssignments,
  deleteCourse,
  loadAssignmentDuplicatePairs,
  confirmAssignmentDuplicate,
  dismissAssignmentDuplicate,
  type CourseDetail,
  type AssignmentDuplicatePair,
} from "@/lib/supabase/courses";
import { loadSemester, type SemesterInput } from "@/lib/supabase/semesters";
import { regenerateClassBlocksForCourse } from "@/lib/supabase/scheduleBlocks";
import { loadProfile, updatePreferredClassDurationMinutes } from "@/lib/supabase/profile";
import { formatKoreanDateWithWeekday } from "@/lib/syllabus/formatCourse";
import { MIDTERM_SUBSTITUTE_TITLE, FINAL_SUBSTITUTE_TITLE } from "@/lib/scheduling/examSubstitute";

// `/semester/course/[courseId]` — 과목 상세: 학기 화면에서 과목 카드를 누르면 들어온다.
// 모든 필드가 alwaysEditing(= 항목마다 "연필→체크" 없이 입력하는 즉시 저장) 패턴을 쓴다 — 예전엔
// 항목별로 따로 연필→체크를 눌러야 저장되는 방식이었는데, "새 항목을 추가하고 체크를 안 눌러서
// 저장이 안 되는" 실제 데이터 유실 사고가 있었다(과제 하나가 DB에 아예 안 들어가 있었음).
// 이 화면에선 isEditingBasics 하나로 "보기/수정" 전체를 묶어서, 수정 모드가 아닐 땐 아예 편집
// UI 자체가 안 보이게(각 필드의 alwaysEditing={isEditingBasics} + showToggle={false}) 만든다.
const BACK_ROUTE = "/semester";

export default function CourseDetailPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const router = useRouter();
  const { courseId } = use(params);
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [duplicatePairs, setDuplicatePairs] = useState<AssignmentDuplicatePair[]>([]);
  const [semester, setSemester] = useState<SemesterInput | null>(null);
  const [classDurationMinutes, setClassDurationMinutes] = useState(75);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // 화면 전체를 "보기/수정" 한 토글로 묶는다 — 과목명·중간고사·기말고사는 저장하기를 눌러야
  // 반영되고(draft), 수업시간·평가비중·과제는 원래도 바뀌는 즉시 저장되지만(alwaysEditing) 이
  // 토글이 꺼져 있는 동안은 아예 편집 UI 자체를 숨겨서 "수정하기 전엔 아무것도 못 건드린다"를
  // 구조적으로 보장한다 — showToggle={false}로 각 칸 자체의 연필 버튼도 같이 없앤다.
  const [isEditingBasics, setIsEditingBasics] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftMidtermDateIso, setDraftMidtermDateIso] = useState<string | null>(null);
  const [draftFinalDateIso, setDraftFinalDateIso] = useState<string | null>(null);
  const [isSavingBasics, setIsSavingBasics] = useState(false);

  // meetings/assignments는 "통째로 지우고 다시 넣는" 방식이라, 저장 요청이 겹치면(예: 과제 이름
  // 입력하고 바로 이어서 날짜도 입력) 두 저장이 서로 순서를 앞지르면서 같은 항목이 중복으로 남는
  // 경쟁 상태가 생긴다. 큐에 순서대로 넣어서 이전 저장이 끝난 뒤에만 다음 저장이 시작되게 막는다.
  const meetingsSaveQueue = useRef(Promise.resolve());
  const assignmentsSaveQueue = useRef(Promise.resolve());

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [result, semesterResult, profileResult, duplicateResult] = await Promise.all([
          loadCourseDetail(supabase, courseId),
          loadSemester(supabase),
          loadProfile(supabase).catch(() => null),
          loadAssignmentDuplicatePairs(supabase, courseId),
        ]);
        if (!cancelled) {
          if (!result) {
            setLoadError("과목을 찾을 수 없어요.");
          } else {
            setCourse(result);
          }
          setSemester(semesterResult);
          if (profileResult) setClassDurationMinutes(profileResult.preferredClassDurationMinutes);
          setDuplicatePairs(duplicateResult);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "과목을 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  async function persistFields(patch: Parameters<typeof updateCourseFields>[2]) {
    setSaveError(null);
    try {
      const supabase = createClient();
      await updateCourseFields(supabase, courseId, patch);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
    }
  }

  function handleMeetingsChange(next: ClassMeeting[]) {
    setCourse((current) => (current ? { ...current, meetings: next } : current));
    meetingsSaveQueue.current = meetingsSaveQueue.current.then(async () => {
      setSaveError(null);
      try {
        const supabase = createClient();
        await replaceCourseMeetings(supabase, courseId, next);
        // course_meetings만 바꾸면 실제 캘린더엔 반영이 안 돼서, 학기 정보가 있으면
        // 그 수업의 캘린더 일정도 지금 수업 시간 기준으로 다시 만들어준다.
        if (semester && course) {
          await regenerateClassBlocksForCourse(supabase, {
            courseId,
            courseName: course.name,
            meetings: next,
            semester,
          });
        }
        // 방금 설정한 수업 길이를 "다음 기본값"으로 기억해둔다 (부가 기능이라 실패해도 무시).
        const learnedDuration = lastMeetingDurationMinutes(next);
        if (learnedDuration) {
          updatePreferredClassDurationMinutes(supabase, learnedDuration).catch(() => {});
        }
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
      }
    });
  }

  // 과목명/중간고사/기말고사를 한꺼번에 수정 모드로 바꾼다 — 수업시간·평가비중·과제는 이미
  // alwaysEditing(입력하는 즉시 저장)이라 이 토글과 상관없이 항상 바로 편집 가능하다.
  function startEditingBasics() {
    if (!course) return;
    setDraftName(course.name);
    setDraftMidtermDateIso(course.midtermDateIso);
    setDraftFinalDateIso(course.finalDateIso);
    setIsEditingBasics(true);
  }

  async function handleSaveBasics() {
    if (!course) return;
    setIsSavingBasics(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await updateCourseFields(supabase, courseId, {
        name: draftName,
        midtermDateIso: draftMidtermDateIso,
        finalDateIso: draftFinalDateIso,
      });
      setCourse((current) =>
        current
          ? { ...current, name: draftName, midtermDateIso: draftMidtermDateIso, finalDateIso: draftFinalDateIso }
          : current
      );
      setIsEditingBasics(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
    } finally {
      setIsSavingBasics(false);
    }
  }

  function handleAssignmentsChange(next: AssignmentInput[]) {
    setCourse((current) => (current ? { ...current, assignments: next } : current));
    assignmentsSaveQueue.current = assignmentsSaveQueue.current.then(async () => {
      setSaveError(null);
      try {
        const supabase = createClient();
        await replaceCourseAssignments(supabase, courseId, next);
        // 방금 저장하면서 마감일이 같은 과제가 또 생겼을 수도 있으니 다시 불러온다.
        const duplicateResult = await loadAssignmentDuplicatePairs(supabase, courseId);
        setDuplicatePairs(duplicateResult);
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
      }
    });
  }

  // "맞아요" — 고른 쪽 과제를 지운다. 과제 목록 화면에서도 바로 사라지게 course.assignments에서도 뺀다.
  async function handleConfirmDuplicate(pair: AssignmentDuplicatePair, deleteId: string) {
    setSaveError(null);
    try {
      const supabase = createClient();
      await confirmAssignmentDuplicate(supabase, deleteId);
      setCourse((current) =>
        current ? { ...current, assignments: current.assignments.filter((a) => a.id !== deleteId) } : current
      );
      setDuplicatePairs((current) => current.filter((item) => item.id !== pair.id));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "처리하지 못했어요.");
    }
  }

  // "아니에요, 둘 다 둘게요" — 의심 표시만 지운다.
  async function handleDismissDuplicate(pair: AssignmentDuplicatePair) {
    setSaveError(null);
    try {
      const supabase = createClient();
      await dismissAssignmentDuplicate(supabase, pair.id);
      setDuplicatePairs((current) => current.filter((item) => item.id !== pair.id));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "처리하지 못했어요.");
    }
  }

  async function handleDelete() {
    setIsDeleting(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await deleteCourse(supabase, courseId);
      router.push(BACK_ROUTE);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "삭제하지 못했어요.");
      setIsDeleting(false);
    }
  }

  if (!loadError && course === null) {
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
          onClick={() => router.push(BACK_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <h1 className="flex-1 text-xl font-bold text-slate-900 dark:text-slate-50">
          {course?.name ?? "과목 상세"}
        </h1>
        {course &&
          (isEditingBasics ? (
            <button
              type="button"
              onClick={handleSaveBasics}
              disabled={isSavingBasics}
              className="flex shrink-0 items-center gap-1 text-sm font-bold text-sky-500 dark:text-sky-400 disabled:opacity-60"
            >
              <CheckIcon className="h-4 w-4" />
              {isSavingBasics ? "저장 중..." : "저장하기"}
            </button>
          ) : (
            <button
              type="button"
              onClick={startEditingBasics}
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

        {saveError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}

        {course && (
          <div className="flex flex-col gap-3">
            {isEditingBasics ? (
              <EditableField label="과목명" value={draftName} onChange={setDraftName} alwaysEditing />
            ) : (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <span className="text-sm text-slate-400 dark:text-slate-500">과목명</span>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">{course.name}</p>
              </div>
            )}
            <CourseSemesterField courseId={courseId} />
            <ClassMeetingsField
              meetings={course.meetings}
              needsReview={false}
              onChange={handleMeetingsChange}
              alwaysEditing={isEditingBasics}
              showToggle={false}
              defaultDurationMinutes={classDurationMinutes}
            />
            {isEditingBasics ? (
              <ExamDateField
                label="중간고사"
                examDateIso={draftMidtermDateIso}
                assignments={course.assignments}
                substituteTitle={MIDTERM_SUBSTITUTE_TITLE}
                onChangeExamDate={setDraftMidtermDateIso}
                onChangeAssignments={handleAssignmentsChange}
                alwaysEditing
              />
            ) : (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <span className="text-sm text-slate-400 dark:text-slate-500">중간고사</span>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                  {formatKoreanDateWithWeekday(course.midtermDateIso)}
                </p>
              </div>
            )}
            {isEditingBasics ? (
              <ExamDateField
                label="기말고사"
                examDateIso={draftFinalDateIso}
                assignments={course.assignments}
                substituteTitle={FINAL_SUBSTITUTE_TITLE}
                onChangeExamDate={setDraftFinalDateIso}
                onChangeAssignments={handleAssignmentsChange}
                alwaysEditing
              />
            ) : (
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <span className="text-sm text-slate-400 dark:text-slate-500">기말고사</span>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                  {formatKoreanDateWithWeekday(course.finalDateIso)}
                </p>
              </div>
            )}
            <GradeWeightsField
              weights={course.weights}
              needsReview={course.weightsNeedsReview}
              onChange={(next) => {
                setCourse((current) => (current ? { ...current, weights: next } : current));
                persistFields({ weights: next });
              }}
              alwaysEditing={isEditingBasics}
              showToggle={false}
            />

            {duplicatePairs.map((pair) => (
              <AssignmentDuplicateBanner
                key={pair.id}
                titleA={pair.title}
                titleB={pair.duplicateOfTitle}
                onDeleteA={() => handleConfirmDuplicate(pair, pair.id)}
                onDeleteB={() => handleConfirmDuplicate(pair, pair.duplicateOfId)}
                onDismiss={() => handleDismissDuplicate(pair)}
              />
            ))}

            <AssignmentsField
              assignments={course.assignments}
              onChange={handleAssignmentsChange}
              alwaysEditing={isEditingBasics}
              showToggle={false}
              backTo={`/semester/course/${courseId}`}
            />

            <div className="mt-4 rounded-xl border border-rose-200 dark:border-rose-500/30 p-4">
              {!confirmingDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="flex w-full items-center justify-center gap-1.5 text-sm font-bold text-rose-600 dark:text-rose-400"
                >
                  <TrashIcon className="h-4 w-4" />
                  과목 삭제
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-rose-600 dark:text-rose-400">
                    정말 삭제할까요? 이 과목의 과제·수업 시간 정보와, 캘린더에 이미 배치된 이 과목 관련 일정도 함께 삭제돼요.
                  </p>
                  <div className="flex items-center gap-2">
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
                      {isDeleting ? "삭제 중..." : "삭제하기"}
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
