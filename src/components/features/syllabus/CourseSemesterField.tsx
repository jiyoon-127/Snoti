"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { setCoursesSemester } from "@/lib/supabase/courses";
import { loadSemesterOptions, type SemesterOption } from "@/lib/supabase/semesters";

// 과목 화면의 "학기" 드롭다운(0054) — 이 과목이 어느 학기 과목인지 정한다. 수강 기록이 이 값으로 학기를 나눈다.
// 학기 자체(기간·이름)는 학기 설정 화면에서 만들고 고친다. 고르는 즉시 저장한다.
// "학기 미지정"은 고를 수 없다 — 비워 두면 수강 기록이 다시 등록 시각으로 추측해서 고른 대로 보이지 않는다.
export function CourseSemesterField({ courseId }: { courseId: string }) {
  const [options, setOptions] = useState<SemesterOption[] | null>(null);
  const [value, setValue] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    Promise.all([
      loadSemesterOptions(supabase),
      supabase.from("courses").select("semester_id").eq("id", courseId).maybeSingle(),
    ])
      .then(([list, course]) => {
        if (cancelled) return;
        setOptions(list);
        setValue(course.data?.semester_id ?? "");
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  async function handleChange(next: string) {
    const previous = value;
    setValue(next);
    setIsSaving(true);
    setError(null);
    try {
      await setCoursesSemester(createClient(), [courseId], next);
    } catch (err) {
      setValue(previous);
      setError(err instanceof Error ? err.message : "학기를 바꾸지 못했어요.");
    } finally {
      setIsSaving(false);
    }
  }

  // 학기를 하나도 안 만들었으면 고를 게 없으니 보여주지 않는다.
  if (!options || options.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <label htmlFor={`course-semester-${courseId}`} className="text-sm text-slate-400 dark:text-slate-500">
        학기
      </label>
      <select
        id={`course-semester-${courseId}`}
        value={value}
        onChange={(event) => handleChange(event.target.value)}
        disabled={isSaving}
        className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50"
      >
        {value === "" && (
          <option value="" disabled>
            학기 선택
          </option>
        )}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
            {option.isCurrent ? " (현재)" : ""}
          </option>
        ))}
      </select>
      {error && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}
