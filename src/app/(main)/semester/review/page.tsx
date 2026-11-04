"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { ExamDateField } from "@/components/features/syllabus/ExamDateField";
import { GradeWeightsField } from "@/components/features/syllabus/GradeWeightsField";
import { ClassMeetingsField, lastMeetingDurationMinutes } from "@/components/features/syllabus/ClassMeetingsField";
import { AssignmentsField } from "@/components/features/syllabus/AssignmentsField";
import { useSyllabusUpload } from "@/components/features/syllabus/SyllabusUploadContext";
import type { Course } from "@/components/features/syllabus/course";
import { createClient } from "@/lib/supabase/client";
import { saveCourses } from "@/lib/supabase/courses";
import { saveSemester, startNewSemester, loadSemester } from "@/lib/supabase/semesters";
import { generateClassBlocks, saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadProfile, updatePreferredClassDurationMinutes } from "@/lib/supabase/profile";

// `/semester/review` — AI 분석 결과 확인·검수 (ui_designs/03_result.png)
const UPLOAD_ROUTE = "/semester/upload";
const NEXT_ROUTE = "/semester/schedule-preview";

// 학기 시작/종료일은 이 확정 화면에서 입력받는다.
const MIDTERM_SUBSTITUTE_TITLE = "중간고사 대체 과제";
const FINAL_SUBSTITUTE_TITLE = "기말고사 대체 과제";

export default function SyllabusReviewPage() {
  const router = useRouter();
  const {
    courses: contextCourses,
    setCourses: setContextCourses,
    isNewSemester,
    setIsNewSemester,
  } = useSyllabusUpload();
  const [courses, setCourses] = useState<Course[]>(contextCourses ?? []);
  const [courseIndex, setCourseIndex] = useState(0);
  // 학기 날짜는 미리 채우지 않는다 — 예전엔 봄학기 날짜가 들어 있어서, 못 보고 넘어가면 일정이 엉뚱한 기간에 만들어졌다.
  const [semesterStart, setSemesterStart] = useState("");
  const [semesterEnd, setSemesterEnd] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [classDurationMinutes, setClassDurationMinutes] = useState(75);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const profile = await loadProfile(supabase);
        if (!cancelled && profile) setClassDurationMinutes(profile.preferredClassDurationMinutes);
      } catch {
        // 못 불러와도 기본값(75분)으로 그냥 진행한다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 분석 결과 없이(예: 새로고침, 직접 접근) 이 화면에 들어온 경우 업로드로 되돌린다
  useEffect(() => {
    if (!contextCourses || contextCourses.length === 0) {
      router.replace(UPLOAD_ROUTE);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 이미 등록된 학기가 있으면(예: 강의계획서를 여러 번 업로드하는 경우) 그 값을 채운다.
  // 단, "다음 학기 시작하기"로 들어온 경우엔 지난 학기 날짜를 그대로 채우면 안 되니 비워 둔다.
  useEffect(() => {
    if (isNewSemester) return;
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const semester = await loadSemester(supabase);
        if (!cancelled && semester) {
          setSemesterStart(semester.startDate);
          setSemesterEnd(semester.endDate);
        }
      } catch {
        // 불러오기 실패해도 사용자가 직접 입력하면 되니 조용히 무시한다
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (courses.length === 0) {
    return null;
  }

  const course = courses[courseIndex];
  const isFirstCourse = courseIndex === 0;
  const isLastCourse = courseIndex === courses.length - 1;

  function patchCourse(patch: Partial<Course>) {
    setCourses((current) =>
      current.map((item, index) =>
        index === courseIndex ? { ...item, ...patch } : item
      )
    );
  }

  function handlePrevious() {
    if (isFirstCourse) {
      router.push(UPLOAD_ROUTE);
      return;
    }
    setCourseIndex((index) => index - 1);
  }

  async function handleConfirm() {
    // 구글폼 필수 입력처럼, 이 과목의 요일을 안 골랐으면 다음 과목으로도 최종 저장으로도
    // 못 넘어가게 막는다 — AI가 분석 실패해서 비어있거나, 사용자가 실수로 다 지운 경우 둘 다 해당.
    if (course.meetings.length === 0) {
      setSaveError("요일을 선택해주세요.");
      return;
    }
    setSaveError(null);

    if (!isLastCourse) {
      setCourseIndex((index) => index + 1);
      return;
    }

    if (!semesterStart || !semesterEnd || semesterStart >= semesterEnd) {
      setSaveError("학기 시작일과 종료일을 입력해주세요. 종료일은 시작일보다 뒤여야 해요.");
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();

      // 1) 과목·과제·수업 시간 저장 (방금 생성된 과목의 실제 DB id를 돌려받는다)
      const savedCourses = await saveCourses(supabase, courses);

      // 2) 학기 시작/종료일 저장 — "다음 학기 시작하기"로 왔으면 지금 학기를 지난 학기로 넘기고 새로 만든다
      if (isNewSemester) {
        await startNewSemester(supabase, { startDate: semesterStart, endDate: semesterEnd });
      } else {
        await saveSemester(supabase, { startDate: semesterStart, endDate: semesterEnd });
      }

      // 3) 학기 기간 동안 매주 반복되는 수업 일정을 schedule_blocks에 생성
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
      }

      const classBlocks = generateClassBlocks(
        { startDate: semesterStart, endDate: semesterEnd },
        savedCourses.map((saved) => ({
          courseId: saved.id,
          courseName: saved.name,
          meetings: saved.meetings,
        })),
        user.id
      );
      await saveScheduleBlocks(supabase, classBlocks);

      // 방금 확정한 수업 길이를 "다음 기본값"으로 기억해둔다 (부가 기능이라 실패해도 무시).
      const learnedDuration = lastMeetingDurationMinutes(courses.flatMap((c) => c.meetings));
      if (learnedDuration) {
        updatePreferredClassDurationMinutes(supabase, learnedDuration).catch(() => {});
      }

      setContextCourses(courses);
      setIsNewSemester(false);
      router.push(NEXT_ROUTE);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "저장 중 오류가 발생했어요."
      );
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-4 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            분석 결과 확인
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {course.name} · {courseIndex + 1}/{courses.length}
          </p>
        </div>
        {course.weightsNeedsReview && (
          <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-600 dark:text-amber-400">
            검토 필요
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {course.analysisFailed && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            <p className="font-bold">이 파일은 분석에 실패했어요</p>
            <p className="mt-1">
              {course.analysisErrorMessage ?? "강의계획서를 분석하지 못했어요. 잠시 후 다시 시도해주세요."}
            </p>
            <p className="mt-1 text-rose-500/80 dark:text-rose-400/80">
              아래 항목들은 직접 입력해야 해요. 처음부터 다시 시도하려면 &quot;이전&quot;을 눌러 다시 업로드해주세요.
            </p>
          </div>
        )}
        <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-sm text-slate-400 dark:text-slate-500">학기 기간</p>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="date"
              value={semesterStart}
              onChange={(event) => setSemesterStart(event.target.value)}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm"
            />
            <span className="text-slate-400 dark:text-slate-500">—</span>
            <input
              type="date"
              value={semesterEnd}
              onChange={(event) => setSemesterEnd(event.target.value)}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-3">
          <EditableField
            key={`${course.id}-name`}
            label="과목명"
            value={course.name}
            onChange={(next) => patchCourse({ name: next })}
          />
          <ClassMeetingsField
            key={`${course.id}-meetings`}
            meetings={course.meetings}
            needsReview={course.meetingsNeedsReview}
            onChange={(next) =>
              patchCourse({ meetings: next, meetingsNeedsReview: false })
            }
            alwaysEditing
            defaultDurationMinutes={classDurationMinutes}
          />
          <ExamDateField
            key={`${course.id}-midterm`}
            label="중간고사"
            examDateIso={course.midtermDateIso}
            assignments={course.rawAssignments}
            substituteTitle={MIDTERM_SUBSTITUTE_TITLE}
            onChangeExamDate={(next) => patchCourse({ midtermDateIso: next })}
            onChangeAssignments={(next) => patchCourse({ rawAssignments: next })}
            alwaysEditing
          />
          <ExamDateField
            key={`${course.id}-final`}
            label="기말고사"
            examDateIso={course.finalDateIso}
            assignments={course.rawAssignments}
            substituteTitle={FINAL_SUBSTITUTE_TITLE}
            onChangeExamDate={(next) => patchCourse({ finalDateIso: next })}
            onChangeAssignments={(next) => patchCourse({ rawAssignments: next })}
            alwaysEditing
          />
          <AssignmentsField
            key={`${course.id}-assignments`}
            assignments={course.rawAssignments}
            onChange={(next) => patchCourse({ rawAssignments: next })}
            alwaysEditing
          />
          <GradeWeightsField
            key={`${course.id}-weights`}
            weights={course.weights}
            needsReview={course.weightsNeedsReview}
            onChange={(next) =>
              patchCourse({ weights: next, weightsNeedsReview: false })
            }
            alwaysEditing
          />
        </div>

        {saveError && (
          <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {saveError}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={handlePrevious}
          disabled={isSaving}
          className="rounded-xl bg-slate-100 dark:bg-slate-800 px-6 py-4 text-base font-bold text-slate-500 dark:text-slate-400 disabled:opacity-60"
        >
          이전
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isSaving}
          className="flex-1 rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSaving ? "저장 중..." : "확정하기"}
        </button>
      </div>
    </div>
  );
}
