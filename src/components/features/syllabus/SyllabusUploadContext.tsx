"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { Course } from "@/components/features/syllabus/course";

type SyllabusUploadContextValue = {
  files: File[];
  setFiles: (files: File[]) => void;
  courses: Course[] | null;
  setCourses: (courses: Course[] | null) => void;
};

const SyllabusUploadContext = createContext<SyllabusUploadContextValue | null>(null);

export function SyllabusUploadProvider({ children }: { children: ReactNode }) {
  const [files, setFiles] = useState<File[]>([]);
  const [courses, setCourses] = useState<Course[] | null>(null);

  return (
    <SyllabusUploadContext.Provider value={{ files, setFiles, courses, setCourses }}>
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
