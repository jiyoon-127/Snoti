"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { Course } from "@/components/features/syllabus/course";

type SyllabusUploadContextValue = {
  // 그룹 하나 = 과목 하나. 여러 파일이 든 그룹은 "같은 강의계획서의 여러 페이지"로 합쳐서 분석한다.
  fileGroups: File[][];
  setFileGroups: (fileGroups: File[][]) => void;
  courses: Course[] | null;
  setCourses: (courses: Course[] | null) => void;
  // "다음 학기 시작하기"를 거쳐 들어왔는지 — true면 review/setup 확정 시 지금 학기를 지난 학기로
  // 넘기고 새 학기를 만든다(startNewSemester). false(기본)면 지금 학기를 그대로 수정한다(saveSemester).
  isNewSemester: boolean;
  setIsNewSemester: (value: boolean) => void;
};

const SyllabusUploadContext = createContext<SyllabusUploadContextValue | null>(null);

export function SyllabusUploadProvider({ children }: { children: ReactNode }) {
  const [fileGroups, setFileGroups] = useState<File[][]>([]);
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [isNewSemester, setIsNewSemester] = useState(false);

  return (
    <SyllabusUploadContext.Provider
      value={{ fileGroups, setFileGroups, courses, setCourses, isNewSemester, setIsNewSemester }}
    >
      {children}
    </SyllabusUploadContext.Provider>
  );
}

export function useSyllabusUpload() {
  const context = useContext(SyllabusUploadContext);
  if (!context) {
    throw new Error("useSyllabusUpload must be used within SyllabusUploadProvider");
  }
  return context;
}
