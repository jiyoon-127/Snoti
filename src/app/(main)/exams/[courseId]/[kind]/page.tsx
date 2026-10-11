"use client";

import { use } from "react";
import { ExamStudyPlanner } from "@/components/features/schedule/ExamStudyPlanner";

// 시험 목록과 같은 계획 UI와 저장 경로를 사용한다.
export default function ExamPlanPage({ params }: {
  params: Promise<{ courseId: string; kind: string }>;
}) {
  const { courseId, kind } = use(params);
  if (kind !== "midterm" && kind !== "final") return <p className="px-4 py-6">시험 정보를 찾을 수 없어요.</p>;
  return <ExamStudyPlanner key={`${courseId}:${kind}`} focusCourseId={courseId} focusKind={kind} />;
}
