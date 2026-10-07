"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, SparkleIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { useSyllabusUpload } from "@/components/features/syllabus/SyllabusUploadContext";
import { createClient } from "@/lib/supabase/client";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadFocusPattern, type FocusPattern } from "@/lib/supabase/report";
import { loadProfile } from "@/lib/supabase/profile";
import { formatMinutesEnglish } from "@/lib/duration";

// `/semester/report/pattern` — 학습 패턴 분석 (ui_designs/22_pattern.png)
const DEFAULT_USER_NAME = "하루";
const REPORT_ROUTE = "/semester/report";
const SEMESTER_ROUTE = "/semester";
const NEXT_SEMESTER_ROUTE = "/semester/upload";
const CHART_HEIGHT_PX = 140;
// 실제 공부 시간대는 대부분 이 범위 안이라, 새벽 시간까지 다 보여주면 대부분 빈 막대만 늘어난다.
const CHART_START_HOUR = 6;
const CHART_END_HOUR = 23;

function hourLabelKorean(hour: number): string {
  const period = hour < 12 ? "오전" : "오후";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${period} ${displayHour}시`;
}

export default function StudyPatternPage() {
  const router = useRouter();
  const { setIsNewSemester } = useSyllabusUpload();
  const [userName, setUserName] = useState(DEFAULT_USER_NAME);
  const [pattern, setPattern] = useState<FocusPattern | null>(null);
  const [hasSemester, setHasSemester] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [semester, profile] = await Promise.all([
          loadSemester(supabase),
          loadProfile(supabase),
        ]);

        if (cancelled) return;
        if (profile?.displayName) setUserName(profile.displayName);

        if (!semester) {
          setHasSemester(false);
          return;
        }

        setHasSemester(true);
        const result = await loadFocusPattern(supabase, semester);
        if (!cancelled) setPattern(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "학습 패턴을 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleStartNextSemester() {
    setIsNewSemester(true);
    router.push(NEXT_SEMESTER_ROUTE);
  }

  const visibleBuckets =
    pattern?.hourlyBuckets.filter(
      (bucket) => bucket.hour >= CHART_START_HOUR && bucket.hour <= CHART_END_HOUR
    ) ?? [];
  const maxCount = Math.max(1, ...visibleBuckets.map((bucket) => bucket.count));

  if (!loadError && pattern === null && hasSemester !== false) {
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
          onClick={() => router.push(REPORT_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">학습 패턴 분석</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {userName} 님의 한 학기 데이터
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {!loadError && hasSemester === false && (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            아직 등록된 학기가 없어요.
          </div>
        )}

        {!loadError && pattern && (
          <>
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">시간대별 집중도</p>
            <div className="mt-2 rounded-xl bg-slate-50 dark:bg-slate-800 p-4">
              <div className="flex items-end gap-1" style={{ height: CHART_HEIGHT_PX }}>
                {visibleBuckets.map((bucket) => {
                  const isBest = bucket.hour === pattern.bestHour;
                  const heightPercent = (bucket.count / maxCount) * 100;
                  return (
                    <div key={bucket.hour} className="flex flex-1 flex-col items-center">
                      <div
                        className={
                          isBest
                            ? "w-full rounded-md bg-sky-400"
                            : "w-full rounded-md bg-sky-100 dark:bg-sky-500/15"
                        }
                        style={{ height: `${Math.max(2, heightPercent)}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex gap-1">
                {visibleBuckets.map((bucket) => (
                  <span
                    key={bucket.hour}
                    className={
                      bucket.hour === pattern.bestHour
                        ? "flex-1 text-center text-xs font-bold text-sky-600 dark:text-sky-400"
                        : "flex-1 text-center text-xs text-slate-400 dark:text-slate-500"
                    }
                  >
                    {bucket.hour}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-sky-50 dark:bg-sky-500/10 p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
                <SparkleIcon className="h-4 w-4" />
                학습 패턴 분석
              </p>
              <p className="mt-1.5 text-base font-bold text-slate-900 dark:text-slate-50">
                {pattern.bestHour !== null
                  ? `가장 집중이 잘 된 시간대 · ${hourLabelKorean(pattern.bestHour)}대`
                  : "아직 데이터가 부족해요"}
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {pattern.completionRatePercent !== null
                  ? `완료율 ${pattern.completionRatePercent}%`
                  : "완료 기록 없음"}
                {pattern.averageFocusMinutes !== null &&
                  ` · 평균 집중 ${formatMinutesEnglish(pattern.averageFocusMinutes)}`}
              </p>
            </div>

            {pattern.bestHour !== null && (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
                💡 다음 학기엔{" "}
                <span className="font-bold">{hourLabelKorean(pattern.bestHour)}대</span>에
                우선 배치해보면 좋아요
              </div>
            )}
          </>
        )}
      </div>

      <div className="px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={hasSemester === false ? () => router.push(SEMESTER_ROUTE) : handleStartNextSemester}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          {hasSemester === false ? "학기 등록하러 가기" : "다음 학기 시작하기 →"}
        </button>
      </div>
    </div>
  );
}
