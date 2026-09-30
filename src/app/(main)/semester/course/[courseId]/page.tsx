"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { ExamDateField } from "@/components/features/syllabus/ExamDateField";
import { GradeWeightsField } from "@/components/features/syllabus/GradeWeightsField";
import { ClassMeetingsField } from "@/components/features/syllabus/ClassMeetingsField";
import { AssignmentsField, type AssignmentInput } from "@/components/features/syllabus/AssignmentsField";
import type { ClassMeeting } from "@/components/features/syllabus/course";
import { ChevronLeftIcon, TrashIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import {
  loadCourseDetail,
  updateCourseFields,
  replaceCourseMeetings,
  replaceCourseAssignments,
  deleteCourse,
  type CourseDetail,
} from "@/lib/supabase/courses";
import { loadSemester, type SemesterInput } from "@/lib/supabase/semesters";
import { regenerateClassBlocksForCourse } from "@/lib/supabase/scheduleBlocks";

// `/semester/course/[courseId]` — 과목 상세: 학기 화면에서 과목 카드를 누르면 들어온다.
// 목록형 필드(수업 시간·평가 비율·과제)는 전부 alwaysEditing으로 쓴다 — 예전엔 연필→체크를 눌러야
// 저장되는 기본 동작 그대로 썼는데, "새 항목을 추가하고 체크를 안 눌러서 저장이 안 되는" 실제
// 데이터 유실 사고가 있었다(과제 하나가 DB에 아예 안 들어가 있었음). alwaysEditing이면 입력할 때마다
// 바로바로 저장되어서 이런 실수가 구조적으로 안 생긴다.
const BACK_ROUTE = "/semester";
const MIDTERM_SUBSTITUTE_TITLE = "중간고사 대체 과제";
const FINAL_SUBSTITUTE_TITLE = "기말고사 대체 과제";

export default function CourseDetailPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const router = useRouter();
  const { courseId } = use(params);
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [semester, setSemester] = useState<SemesterInput | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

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
        const [result, semesterResult] = await Promise.all([
          loadCourseDetail(supabase, courseId),
          loadSemester(supabase),
        ]);
        if (!cancelled) {
          if (!result) {
            setLoadError("과목을 찾을 수 없어요.");
          } else {
            setCourse(result);
          }
          setSemester(semesterResult);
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

  // 캘린더에 보이는 수업/공부 일정 제목은 courses.name을 그때그때 조인해서 즉석으로 만들기 때문에
  // (scheduleBlockDisplayTitle), 여기서 과목명만 바꾸면 캘린더에도 자동으로 새 이름이 반영된다 —
  // schedule_blocks를 따로 찾아 고쳐줄 필요가 없다.
  async function handleNameChange(next: string) {
    setCourse((current) => (current ? { ...current, name: next } : current));
    persistFields({ name: next });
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
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
      }
    });
  }

  function handleAssignmentsChange(next: AssignmentInput[]) {
    setCourse((current) => (current ? { ...current, assignments: next } : current));
    assignmentsSaveQueue.current = assignmentsSaveQueue.current.then(async () => {
      setSaveError(null);
      try {
        const supabase = createClient();
        await replaceCourseAssignments(supabase, courseId, next);
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "저장하지 못했어요.");
      }
    });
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
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
          {course?.name ?? "과목 상세"}
        </h1>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6">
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
            <EditableField
              label="과목명"
              value={course.name}
              onChange={handleNameChange}
            />
            <ClassMeetingsField
              meetings={course.meetings}
              needsReview={false}
              onChange={handleMeetingsChange}
              alwaysEditing
            />
            <ExamDateField
              label="중간고사"
              examDateIso={course.midtermDateIso}
              assignments={course.assignments}
              substituteTitle={MIDTERM_SUBSTITUTE_TITLE}
              onChangeExamDate={(next) => {
                setCourse((current) => (current ? { ...current, midtermDateIso: next } : current));
                persistFields({ midtermDateIso: next });
              }}
              onChangeAssignments={handleAssignmentsChange}
            />
            <ExamDateField
              label="기말고사"
              examDateIso={course.finalDateIso}
              assignments={course.assignments}
              substituteTitle={FINAL_SUBSTITUTE_TITLE}
              onChangeExamDate={(next) => {
                setCourse((current) => (current ? { ...current, finalDateIso: next } : current));
                persistFields({ finalDateIso: next });
              }}
              onChangeAssignments={handleAssignmentsChange}
            />
            <GradeWeightsField
              weights={course.weights}
              needsReview={course.weightsNeedsReview}
              onChange={(next) => {
                setCourse((current) => (current ? { ...current, weights: next } : current));
                persistFields({ weights: next });
              }}
              alwaysEditing
            />

            <AssignmentsField
              assignments={course.assignments}
              onChange={handleAssignmentsChange}
              alwaysEditing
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
