"use client";

import { useEffect, useState } from "react";
import { StreakCard } from "@/components/features/home/StreakCard";
import { ReportEntryCard } from "@/components/features/report/ReportEntryCard";
import {
  NextActionCard,
  RecoveryCard,
  ReportSummaryCard,
  StudyStatTiles,
  SubjectProgressList,
  UnrecordedNote,
} from "@/components/features/report/ReportInsights";
import { CalendarClockIcon, PieChartIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadWeeklyReport, semesterProgressLabel, type WeeklyReport } from "@/lib/supabase/report";
import { formatMinutesEnglish } from "@/lib/duration";
import { Logo } from "@/components/ui/Logo";
import { Spinner } from "@/components/ui/Spinner";

// `/report` — 리포트 메인. 이번 주 리포트를 보여주고, 바로 아래에서 학기 리포트로 들어간다.
// 숫자 정의는 파일럿 지표와 같다(src/lib/report/studyStats.ts).
const HISTORY_ROUTE = "/report/history";
const SEMESTER_REPORT_ROUTE = "/semester/report";
// 오늘 몇 분 집중해야 스트릭이 늘어나는지 알려주는 문구용 기본값 — home/page.tsx와 동일한 이유로 고정값 유지.
const DEFAULT_MINUTES_TO_EXTEND = 25;

function comparedToLastWeek(report: WeeklyReport): string | undefined {
  const delta = report.stats.studyMinutes - report.previousWeekSamePointMinutes;
  if (delta === 0) return undefined;
  return `지난주 이맘때보다 ${delta > 0 ? "+" : "-"}${formatMinutesEnglish(Math.abs(delta))}`;
}

export default function ReportPage() {
  const [headerLabel, setHeaderLabel] = useState<string | null>(null);
  const [report, setReport] = useState<WeeklyReport | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const [semester, result] = await Promise.all([
          loadSemester(supabase),
          loadWeeklyReport(supabase),
        ]);

        if (cancelled) return;
        if (semester) setHeaderLabel(semesterProgressLabel(semester));
        setReport(result);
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

  if (report === null && !loadError) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pt-6">
        <Logo className="h-10 w-auto" />
        <div className="text-right">
          <p className="text-sm font-semibold text-sky-500 dark:text-sky-400">{headerLabel ?? " "}</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">리포트</h1>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {!loadError && report && (
          <div className="flex flex-col gap-4">
            <StreakCard
              streakDays={report.currentStreakDays}
              minutesToExtend={DEFAULT_MINUTES_TO_EXTEND}
              todayCompleted={report.todayMinutes > 0}
            />

            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">이번 주 리포트</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">{report.rangeLabel}</p>
            </div>

            <ReportSummaryCard summary={report.summary} />
            <StudyStatTiles stats={report.stats} studyNote={comparedToLastWeek(report)} />
            <UnrecordedNote count={report.stats.unrecordedCount} />
            <RecoveryCard recovery={report.stats.recovery} />
            <SubjectProgressList subjects={report.stats.subjects} />
            {report.nextAction && <NextActionCard action={report.nextAction} />}

            <div className="flex flex-col gap-3">
              <ReportEntryCard
                icon={PieChartIcon}
                title="학기 리포트"
                subtitle="한 학기 전체 통계와 학습 패턴 보기"
                href={SEMESTER_REPORT_ROUTE}
              />
              <ReportEntryCard
                icon={CalendarClockIcon}
                title="공부 히스토리"
                subtitle="날짜별로 얼마나 공부했는지 보기"
                href={HISTORY_ROUTE}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
