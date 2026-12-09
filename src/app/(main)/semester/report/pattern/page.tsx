"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, SparkleIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { useSyllabusUpload } from "@/components/features/syllabus/SyllabusUploadContext";
import { createClient } from "@/lib/supabase/client";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadFocusPattern, type FocusPattern } from "@/lib/supabase/report";
import { loadProfile, updatePreferences, type Profile } from "@/lib/supabase/profile";
import { MIN_BLOCKS_FOR_BEST_PERIOD, type DayPeriodKey } from "@/lib/report/studyStats";
import { formatMinutesEnglish } from "@/lib/duration";
import { todayDateOnly } from "@/lib/scheduling/format";

// `/semester/report/pattern` — 학습 패턴 분석 (ui_designs/22_pattern.png)
const DEFAULT_USER_NAME = "사용자";
const REPORT_ROUTE = "/semester/report";
const SEMESTER_ROUTE = "/semester";
const NEXT_SEMESTER_ROUTE = "/semester/upload";
// 실행 비율이 가장 좋았던 구간을 선호 시간대로 추가할 때 쓰는 시간 (밤은 수면 시간과 겹쳐 제안하지 않는다).
const PERIOD_WINDOWS: Partial<Record<DayPeriodKey, { startTime: string; endTime: string; label: string }>> = {
  morning: { startTime: "08:00", endTime: "12:00", label: "8~12시" },
  afternoon: { startTime: "13:00", endTime: "18:00", label: "13~18시" },
  evening: { startTime: "18:00", endTime: "23:00", label: "18~23시" },
};

// "다음 학기 시작하기"를 크게 보여주기 시작하는 날 — 종강일이 있는 주의 전 주 월요일 (YYYY-MM-DD).
// 예: 15일(금) 종강 → 4일(월)부터.
function nextSemesterPromptStart(endDate: string): string {
  const date = new Date(`${endDate}T00:00:00Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday - 7);
  return date.toISOString().slice(0, 10);
}

function percentLabel(rate: number | null): string {
  return rate === null ? "-" : `${Math.round(rate * 100)}%`;
}

export default function StudyPatternPage() {
  const router = useRouter();
  const { setIsNewSemester } = useSyllabusUpload();
  const [userName, setUserName] = useState(DEFAULT_USER_NAME);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAddingWindow, setIsAddingWindow] = useState(false);
  const [addedWindow, setAddedWindow] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [pattern, setPattern] = useState<FocusPattern | null>(null);
  const [hasSemester, setHasSemester] = useState<boolean | null>(null);
  const [semesterEndDate, setSemesterEndDate] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [semester, loadedProfile] = await Promise.all([
          loadSemester(supabase),
          loadProfile(supabase),
        ]);

        if (cancelled) return;
        if (loadedProfile?.displayName) setUserName(loadedProfile.displayName);
        setProfile(loadedProfile);

        if (!semester) {
          setHasSemester(false);
          return;
        }

        setHasSemester(true);
        setSemesterEndDate(semester.endDate);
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

  // 즉석 공부까지 포함해 실제로 가장 많이 공부한 시간대 (공부 기록이 없으면 null)
  const maxStudyMinutes = Math.max(0, ...(pattern?.periods ?? []).map((period) => period.studyMinutes));
  const mostStudied =
    maxStudyMinutes > 0 ? pattern?.periods.find((period) => period.studyMinutes === maxStudyMinutes) ?? null : null;

  const bestWindow = pattern?.best ? PERIOD_WINDOWS[pattern.best.key] : undefined;
  const alreadyPreferred =
    bestWindow !== undefined &&
    (profile?.preferredWindows ?? []).some(
      (window) =>
        window.weekday === null && window.startTime <= bestWindow.startTime && window.endTime >= bestWindow.endTime
    );

  // 돌아본 결과를 바로 다음 배치에 쓰게 한다(Li 외, 2010) — 사용자가 눌러야만 추가된다.
  async function handleAddWindow() {
    if (!profile || !bestWindow) return;
    setIsAddingWindow(true);
    setAddError(null);
    try {
      const preferredWindows = [
        ...profile.preferredWindows,
        { weekday: null, startTime: bestWindow.startTime, endTime: bestWindow.endTime },
      ];
      await updatePreferences(createClient(), {
        preferredWindows,
        preferredDailyMaxMinutes: profile.preferredDailyMaxMinutes,
      });
      setProfile({ ...profile, preferredWindows });
      setAddedWindow(true);
    } catch (error) {
      setAddError(error instanceof Error ? error.message : "선호 시간대를 추가하지 못했어요.");
    } finally {
      setIsAddingWindow(false);
    }
  }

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
            {/* 즉석 공부("바로 집중하기")는 계획이 없어 아래 "계획 실행" 비교에 못 들어가서, 그것만 쓰는 사람은
                화면이 계속 비어 있었다 — 계획 여부와 상관없이 실제로 공부한 시간을 시간대별로 먼저 보여준다. */}
            <section className="mb-4 rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">시간대별 공부 시간</p>
              <div className="mt-3 flex flex-col gap-4">
                {pattern.periods.map((period) => (
                  <div key={period.key}>
                    <div className="flex items-center justify-between text-sm">
                      <span
                        className={
                          period.key === mostStudied?.key
                            ? "font-bold text-sky-600 dark:text-sky-400"
                            : "text-slate-700 dark:text-slate-200"
                        }
                      >
                        {period.label}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {period.studyMinutes > 0 ? formatMinutesEnglish(period.studyMinutes) : "기록 없음"}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={
                          period.key === mostStudied?.key ? "h-2 rounded-full bg-sky-500" : "h-2 rounded-full bg-sky-300"
                        }
                        style={{ width: `${maxStudyMinutes > 0 ? Math.round((period.studyMinutes / maxStudyMinutes) * 100) : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 리포트 카드 모양(흰 카드 안에 제목과 막대)으로 통일 — 과목별 공부 카드와 같다. */}
            <section className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">시간대별 계획 실행</p>
            <div className="mt-3 flex flex-col gap-4">
              {pattern.periods.map((period) => (
                <div key={period.key}>
                  <div className="flex items-center justify-between text-sm">
                    <span
                      className={
                        period.key === pattern.best?.key
                          ? "font-bold text-sky-600 dark:text-sky-400"
                          : "text-slate-700 dark:text-slate-200"
                      }
                    >
                      {period.label}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {period.plannedBlocks > 0
                        ? `${percentLabel(period.rate)} · 공부 ${period.plannedBlocks}개`
                        : "계획한 공부 없음"}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={
                        period.key === pattern.best?.key ? "h-2 rounded-full bg-sky-500" : "h-2 rounded-full bg-sky-300"
                      }
                      style={{ width: `${Math.round((period.rate ?? 0) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            </section>

            <div className="mt-4 rounded-2xl bg-sky-50 p-4 dark:bg-sky-500/10">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
                <SparkleIcon className="h-4 w-4" />
                학습 패턴 분석
              </p>
              <p className="mt-1.5 text-base font-bold text-slate-900 dark:text-slate-50">
                {pattern.best
                  ? `계획대로 가장 잘 된 시간대 · ${pattern.best.label} (${percentLabel(pattern.best.rate)})`
                  : mostStudied
                    ? `가장 많이 공부한 시간대 · ${mostStudied.label} (${formatMinutesEnglish(mostStudied.studyMinutes)})`
                    : "시간대를 비교하기엔 아직 기록이 적어요"}
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {pattern.best
                  ? `계획 실행 ${percentLabel(pattern.executionRate)}`
                  : `계획한 공부가 한 시간대에 ${MIN_BLOCKS_FOR_BEST_PERIOD}개 이상 쌓이면 계획 실행도 비교해 드려요`}
                {pattern.averageFocusMinutes !== null &&
                  ` · 평균 집중 ${formatMinutesEnglish(pattern.averageFocusMinutes)}`}
              </p>
            </div>

            {pattern.best && bestWindow && !alreadyPreferred && !addedWindow && (
              <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="min-w-0 flex-1 text-sm text-slate-700 dark:text-slate-200">
                  {pattern.best.label}({bestWindow.label})에 공부를 먼저 잡아 볼까요?
                </p>
                <button
                  type="button"
                  onClick={handleAddWindow}
                  disabled={isAddingWindow}
                  className="shrink-0 rounded-lg bg-sky-500 px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
                >
                  {isAddingWindow ? "추가 중..." : "선호 시간대에 추가"}
                </button>
              </div>
            )}
            {addedWindow && (
              <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                선호 시간대에 추가했어요. 앞으로 새로 잡는 공부에 반영돼요.
              </p>
            )}
            {addError && <p className="mt-4 text-sm text-rose-600 dark:text-rose-400">{addError}</p>}
          </>
        )}
      </div>

      {/* 학기 중에는 "다음 학기 시작하기"가 분석 화면에서 가장 크게 보여 뜬금없어서, 종강이 가까워진
          (종강 주의 전 주 월요일부터) 뒤에만 큰 버튼으로, 그 전엔 작은 글씨 링크로 보여준다. */}
      {hasSemester === false || (semesterEndDate !== null && todayDateOnly() >= nextSemesterPromptStart(semesterEndDate)) ? (
        <div className="px-4 pb-8 pt-4">
          <button
            type="button"
            onClick={hasSemester === false ? () => router.push(SEMESTER_ROUTE) : handleStartNextSemester}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
          >
            {hasSemester === false ? "학기 등록하러 가기" : "다음 학기 시작하기 →"}
          </button>
        </div>
      ) : (
        hasSemester === true && (
          <div className="px-4 pb-8 pt-4 text-center">
            <button
              type="button"
              onClick={handleStartNextSemester}
              className="text-sm text-slate-400 underline underline-offset-2 dark:text-slate-500"
            >
              다음 학기 시작하기
            </button>
          </div>
        )
      )}
    </div>
  );
}
