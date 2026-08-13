"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EditableField } from "@/components/features/syllabus/EditableField";
import {
  GradeWeightsField,
  type GradeWeights,
} from "@/components/features/syllabus/GradeWeightsField";

// `/semester/review` — AI 분석 결과 확인·검수 (ui_designs/03_result.png)
type Course = {
  id: string;
  name: string;
  midterm: string;
  final: string;
  assignmentsSummary: string;
  weights: GradeWeights;
  weightsNeedsReview: boolean;
};

const INITIAL_COURSES: Course[] = [
  {
    id: "c1",
    name: "자료구조",
    midterm: "5월 2일 (토)",
    final: "6월 18일 (목)",
    assignmentsSummary: "총 3개",
    weights: { midterm: 30, final: 40, assignment: 30 },
    weightsNeedsReview: true,
  },
  {
    id: "c2",
    name: "미적분 II",
    midterm: "4월 28일 (화)",
    final: "6월 16일 (화)",
    assignmentsSummary: "총 5개",
    weights: { midterm: 35, final: 35, assignment: 30 },
    weightsNeedsReview: false,
  },
  {
    id: "c3",
    name: "경제학원론",
    midterm: "5월 5일 (화)",
    final: "6월 20일 (토)",
    assignmentsSummary: "총 2개",
    weights: { midterm: 25, final: 45, assignment: 30 },
    weightsNeedsReview: true,
  },
];

const PREVIOUS_ROUTE = "/semester/upload";
const NEXT_ROUTE = "/semester/schedule-preview";

export default function SyllabusReviewPage() {
  const router = useRouter();
  const [courses, setCourses] = useState(INITIAL_COURSES);
  const [courseIndex, setCourseIndex] = useState(0);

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
      router.push(PREVIOUS_ROUTE);
      return;
    }
    setCourseIndex((index) => index - 1);
  }

  function handleConfirm() {
    if (isLastCourse) {
      router.push(NEXT_ROUTE);
      return;
    }
    setCourseIndex((index) => index + 1);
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
      </div>

      <div className="flex items-center gap-3 px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={handlePrevious}
          className="rounded-2xl bg-slate-100 px-6 py-4 text-base font-bold text-slate-500"
        >
          이전
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="flex-1 rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          확정하기
        </button>
      </div>
    </div>
  );
}
