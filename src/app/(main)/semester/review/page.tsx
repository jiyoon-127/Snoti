"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import { GradeWeightsField } from "@/components/features/syllabus/GradeWeightsField";
import { useSyllabusUpload } from "@/components/features/syllabus/SyllabusUploadContext";
import type { Course } from "@/components/features/syllabus/course";
import { createClient } from "@/lib/supabase/client";
import { saveCourses } from "@/lib/supabase/courses";

// `/semester/review` — AI 분석 결과 확인·검수 (ui_designs/03_result.png)
const UPLOAD_ROUTE = "/semester/upload";
const NEXT_ROUTE = "/semester/schedule-preview";

export default function SyllabusReviewPage() {
  const router = useRouter();
  const { courses: contextCourses, setCourses: setContextCourses } = useSyllabusUpload();
  const [courses, setCourses] = useState<Course[]>(contextCourses ?? []);
  const [courseIndex, setCourseIndex] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // 분석 결과 없이(예: 새로고침, 직접 접근) 이 화면에 들어온 경우 업로드로 되돌린다
  useEffect(() => {
    if (!contextCourses || contextCourses.length === 0) {
      router.replace(UPLOAD_ROUTE);
    }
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
    if (!isLastCourse) {
      setCourseIndex((index) => index + 1);
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const supabase = createClient();
      await saveCourses(supabase, courses);
      setContextCourses(courses);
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
      <div className="flex items-start justify-between px-6 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            분석 결과 확인
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {course.name} · {courseIndex + 1}/{courses.length}
          </p>
        </div>
        {course.weightsNeedsReview && (
          <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-600">
            검토 필요
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="flex flex-col gap-3">
          <EditableField
            key={`${course.id}-name`}
            label="과목명"
            value={course.name}
            onChange={(next) => patchCourse({ name: next })}
          />
          <EditableField
            key={`${course.id}-midterm`}
            label="중간고사"
            value={course.midterm}
            onChange={(next) => patchCourse({ midterm: next })}
          />
          <EditableField
            key={`${course.id}-final`}
            label="기말고사"
            value={course.final}
            onChange={(next) => patchCourse({ final: next })}
          />
          <EditableField
            key={`${course.id}-assignments`}
            label="과제"
            value={course.assignmentsSummary}
            onChange={(next) => patchCourse({ assignmentsSummary: next })}
          />
          <GradeWeightsField
            key={`${course.id}-weights`}
            weights={course.weights}
            needsReview={course.weightsNeedsReview}
            onChange={(next) =>
              patchCourse({ weights: next, weightsNeedsReview: false })
            }
          />
        </div>

        {saveError && (
          <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-600">
            {saveError}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={handlePrevious}
          disabled={isSaving}
          className="rounded-2xl bg-slate-100 px-6 py-4 text-base font-bold text-slate-500 disabled:opacity-60"
        >
          이전
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isSaving}
          className="flex-1 rounded-2xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSaving ? "저장 중..." : "확정하기"}
        </button>
      </div>
    </div>
  );
}
