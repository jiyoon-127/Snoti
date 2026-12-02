"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  NextActionCard,
  ReportDetailsCard,
  ReportSummaryCard,
  SubjectProgressList,
} from "@/components/features/report/ReportInsights";
import { ReportHeroCard } from "@/components/features/report/ReportHeroCard";
import { BarChartIcon, ChevronRightIcon, GraduationCapIcon, ShareIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadSemesterReport, semesterProgressLabel, type SemesterReport } from "@/lib/supabase/report";
import { formatMinutesEnglish } from "@/lib/duration";
import { captureAndShare } from "@/lib/shareImage";

// `/semester/report` — 한 학기 리포트 (ui_designs/21_report.png)
// 구성(2026-12-02, 리포트 탭과 같은 모양): 큰 카드(총 공부 시간·주별 막대·실행률·최대 스트릭) → 한 줄 요약 →
// 과목별 → 자세히(회복·기록 없는 공부·예상 시간) → 다음 과제 → 학습 패턴·수강 기록 링크.
const PATTERN_ROUTE = "/semester/report/pattern";
const TRANSCRIPT_ROUTE = "/semester/report/transcript";
const SEMESTER_ROUTE = "/semester";

export default function SemesterReportPage() {
  const router = useRouter();
  const [headerLabel, setHeaderLabel] = useState<string | null>(null);
  const [report, setReport] = useState<SemesterReport | null>(null);
  const [hasSemester, setHasSemester] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const reportContentRef = useRef<HTMLDivElement>(null);

  async function handleShare() {
    if (!reportContentRef.current || isSharing) return;
    setIsSharing(true);
    setShareError(null);
    try {
      await captureAndShare(reportContentRef.current, "snoti-학기리포트.png", "한 학기 리포트");
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "공유에 실패했어요.");
    } finally {
      setIsSharing(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const semester = await loadSemester(supabase);

        if (!semester) {
          if (!cancelled) setHasSemester(false);
          return;
        }

        if (!cancelled) {
          setHasSemester(true);
          setHeaderLabel(semesterProgressLabel(semester));
        }

        const result = await loadSemesterReport(supabase, semester);
        if (!cancelled) setReport(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "리포트를 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!loadError && report === null && hasSemester !== false) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-4 pt-6">
        <div>
        <p className="text-sm font-semibold text-sky-500 dark:text-sky-400">{headerLabel ?? " "}</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">한 학기 리포트</h1>
        </div>
        {report && (
          <button
            type="button"
            onClick={handleShare}
            disabled={isSharing}
            aria-label="리포트 공유하기"
            className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 p-2.5 text-slate-500 dark:text-slate-400 disabled:opacity-60"
          >
            <ShareIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {shareError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {shareError}
          </div>
        )}
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {!loadError && hasSemester === false && (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">아직 등록된 학기가 없어요.</p>
            <button
              type="button"
              onClick={() => router.push(SEMESTER_ROUTE)}
              className="mt-4 rounded-xl bg-sky-500 px-4 py-2 text-sm font-bold text-white"
            >
              학기 등록하러 가기
            </button>
          </div>
        )}

        {!loadError && report && (
          <div ref={reportContentRef} className="bg-white dark:bg-slate-900">
            <div className="flex flex-col gap-4">
              <ReportHeroCard
                periodLabel="이번 학기 전체"
                studyMinutes={report.totalMinutes}
                subLine={[
                  `하루 평균 ${formatMinutesEnglish(report.dailyAverageMinutes)}`,
                  report.previousSemesterDeltaMinutes !== null && report.previousSemesterDeltaMinutes !== 0
                    ? `지난 학기보다 ${report.previousSemesterDeltaMinutes > 0 ? "+" : "-"}${formatMinutesEnglish(
                        Math.abs(report.previousSemesterDeltaMinutes)
                      )}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                executionRate={report.stats.executionRate}
                streak={{
                  label: `최대 ${report.maxStreakDays}일`,
                  ariaLabel: `이번 학기 최대 ${report.maxStreakDays}일 연속 학습, 스트릭 보기`,
                }}
                bars={report.weeks.map((week) => ({
                  key: week.startDate,
                  // 주가 많아 글자가 겹치지 않게 4주마다만 적는다.
                  axisLabel: (week.weekNumber - 1) % 4 === 0 ? `${week.weekNumber}주` : "",
                  ariaName: `${week.weekNumber}주차`,
                  minutes: week.minutes,
                  isCurrent: week.isCurrent,
                  isFuture: week.isFuture,
                }))}
              />
              <ReportSummaryCard summary={report.summary} />
              <SubjectProgressList subjects={report.stats.subjects} />
              <ReportDetailsCard stats={report.stats} durationCorrectionPercent={report.durationCorrectionPercent} />
            </div>
          </div>
        )}

        {/* 다음 행동 버튼과 링크는 공유 이미지에 들어가지 않게 캡처 영역 밖에 둔다. */}
        {!loadError && report?.nextAction && (
          <div className="mt-4">
            <NextActionCard action={report.nextAction} />
          </div>
        )}
        {!loadError && report && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            {[
              { href: PATTERN_ROUTE, icon: BarChartIcon, label: "학습 패턴" },
              { href: TRANSCRIPT_ROUTE, icon: GraduationCapIcon, label: "수강 기록·학점" },
            ].map(({ href, icon: Icon, label }) => (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-2 rounded-xl border border-slate-100 bg-white px-3 py-3 text-sm font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <Icon className="h-4 w-4 shrink-0 text-sky-500" />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                <ChevronRightIcon className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
