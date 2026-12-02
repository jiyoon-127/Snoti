"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { updateCourseGradeInfo } from "@/lib/supabase/courses";
import { loadTranscript, type Transcript } from "@/lib/supabase/transcript";
import { GRADE_OPTIONS } from "@/lib/grades";

// `/semester/report/transcript` — 에브리타임 시간표의 "학점/성적 저장"처럼, 지금까지 들은 과목과
// 학점·평점을 학기별로 기록해두는 화면. 졸업 요건 체크(오리당/TTL 같은) 기능은 범위 밖 —
// 여기는 그냥 가볍게 기록만 남기는 용도다.
const BACK_ROUTE = "/semester/report";

function formatGpa(gpa: number | null): string {
  return gpa === null ? "-" : gpa.toFixed(2);
}

export default function TranscriptPage() {
  const router = useRouter();
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingCourseId, setSavingCourseId] = useState<string | null>(null);

  async function refresh() {
    try {
      const supabase = createClient();
      const result = await loadTranscript(supabase);
      setTranscript(result);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "불러오지 못했어요.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const result = await loadTranscript(supabase);
        if (!cancelled) setTranscript(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "불러오지 못했어요.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreditChange(courseId: string, grade: string | null, value: string) {
    const creditHours = value === "" ? null : Number(value);
    setSavingCourseId(courseId);
    try {
      const supabase = createClient();
      await updateCourseGradeInfo(supabase, courseId, { creditHours, grade });
      await refresh();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "저장하지 못했어요.");
    } finally {
      setSavingCourseId(null);
    }
  }

  async function handleGradeChange(courseId: string, creditHours: number | null, value: string) {
    const grade = value === "" ? null : value;
    setSavingCourseId(courseId);
    try {
      const supabase = createClient();
      await updateCourseGradeInfo(supabase, courseId, { creditHours, grade });
      await refresh();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "저장하지 못했어요.");
    } finally {
      setSavingCourseId(null);
    }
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
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">수강 기록</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {transcript === null ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {/* 리포트 큰 카드(ReportHeroCard)와 같은 모양 — 예전 그라데이션 카드는 학기 리포트를 바꾸면서 여기만 남아 있었다. */}
            <section className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">전체 평점 평균</p>
              <p className="mt-2 text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {formatGpa(transcript.cumulativeGpa)}
                <span className="text-xl font-semibold text-slate-400 dark:text-slate-500"> / 4.3</span>
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">총 {transcript.cumulativeCredits}학점</p>
            </section>

            {transcript.semesters.length === 0 && (
              <p className="text-center text-sm text-slate-400 dark:text-slate-500">
                아직 등록된 과목이 없어요.
              </p>
            )}

            {transcript.semesters.map((semester) => (
              <div key={semester.semesterId ?? "unassigned"} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{semester.label}</p>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    평점평균 {formatGpa(semester.gpa)} · {semester.totalCredits}학점
                  </p>
                </div>

                <div className="flex flex-col gap-2 rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  {semester.courses.map((course) => (
                    <div key={course.id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-700 dark:text-slate-200">
                        {course.name}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        placeholder="학점"
                        defaultValue={course.creditHours ?? ""}
                        onBlur={(event) => handleCreditChange(course.id, course.grade, event.target.value)}
                        disabled={savingCourseId === course.id}
                        className="w-16 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-center text-sm text-slate-900 dark:text-slate-50 outline-none disabled:opacity-60"
                      />
                      <select
                        value={course.grade ?? ""}
                        onChange={(event) =>
                          handleGradeChange(course.id, course.creditHours, event.target.value)
                        }
                        disabled={savingCourseId === course.id}
                        className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none disabled:opacity-60"
                      >
                        <option value="">미정</option>
                        {GRADE_OPTIONS.map((grade) => (
                          <option key={grade} value={grade}>
                            {grade}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
