"use client";

import { useEffect, useState } from "react";
import { ReportFriendsSwitch } from "@/components/features/report/ReportFriendsSwitch";
import Link from "next/link";
import { ReportHeroCard } from "@/components/features/report/ReportHeroCard";
import {
  NextActionCard,
  ReportSummaryCard,
  SubjectProgressList,
} from "@/components/features/report/ReportInsights";
import { CalendarClockIcon, ChevronRightIcon, PieChartIcon } from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadWeeklyReport, semesterProgressLabel, type WeeklyReport } from "@/lib/supabase/report";
import { formatMinutesEnglish } from "@/lib/duration";
import { Logo } from "@/components/ui/Logo";
import { Spinner } from "@/components/ui/Spinner";

// `/report` — 리포트 메인. 이번 주 리포트를 보여주고, 바로 아래에서 학기 리포트로 들어간다.
// 숫자 정의는 파일럿 지표와 같다(src/lib/report/studyStats.ts).
// 구성(2026-12-02): 큰 카드(공부 시간·요일 막대·실행률·스트릭) → 한 줄 요약 → 과목별 → 다음 과제 → 링크.
// 회복·기록 없는 공부 같은 세부 숫자는 학기 리포트에만 둔다(카드가 너무 많아 복잡하다는 피드백).
const HISTORY_ROUTE = "/report/history";
const SEMESTER_REPORT_ROUTE = "/semester/report";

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
      <ReportFriendsSwitch active="report" />

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {!loadError && report && (
          <div className="flex flex-col gap-4">
            <ReportHeroCard
              periodLabel={`이번 주 · ${report.rangeLabel}`}
              studyMinutes={report.stats.studyMinutes}
              subLine={comparedToLastWeek(report)}
              executionRate={report.stats.executionRate}
              unrecordedCount={report.stats.unrecordedCount}
              streak={{
                label: `${report.currentStreakDays}일`,
                ariaLabel: `${report.currentStreakDays}일 연속 학습 중, 스트릭 보기`,
              }}
              bars={report.days.map((day) => ({
                key: day.date,
                axisLabel: day.weekdayLabel,
                ariaName: `${day.weekdayLabel}요일`,
                minutes: day.minutes,
                isCurrent: day.isToday,
                isFuture: day.isFuture,
              }))}
            />
            <ReportSummaryCard summary={report.summary} />
            <SubjectProgressList subjects={report.stats.subjects} />
            {report.nextAction && <NextActionCard action={report.nextAction} />}

            <div className="grid grid-cols-2 gap-3">
              {[
                { href: SEMESTER_REPORT_ROUTE, icon: PieChartIcon, label: "학기 리포트" },
                { href: HISTORY_ROUTE, icon: CalendarClockIcon, label: "공부 히스토리" },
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
          </div>
        )}
      </div>
    </div>
  );
}
