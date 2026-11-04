"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  NextActionCard,
  RecoveryCard,
  ReportSummaryCard,
  StudyStatTiles,
  SubjectProgressList,
  UnrecordedNote,
} from "@/components/features/report/ReportInsights";
import { StatTile } from "@/components/features/schedule/StatTile";
import { SparkleIcon, ShareIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadSemesterReport, semesterProgressLabel, type SemesterReport } from "@/lib/supabase/report";
import { formatMinutesEnglish } from "@/lib/duration";
import { captureAndShare } from "@/lib/shareImage";

// `/semester/report` — 한 학기 리포트 (ui_designs/21_report.png)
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
            <div
              className="rounded-xl p-6 text-center"
              style={{ background: "linear-gradient(135deg, #dbeefe 0%, #dcfce7 100%)" }}
            >
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">총 공부 시간</p>
              <p className="mt-1 text-5xl font-bold text-slate-900 dark:text-slate-50">
                {Math.round(report.totalMinutes / 60)}
                <span className="text-2xl text-slate-600 dark:text-slate-300">시간</span>
              </p>
              <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">
                하루 평균 {formatMinutesEnglish(report.dailyAverageMinutes)}
                {report.previousSemesterDeltaMinutes !== null &&
                  ` · 지난 학기 ${report.previousSemesterDeltaMinutes >= 0 ? "+" : "-"}${Math.round(
                    Math.abs(report.previousSemesterDeltaMinutes) / 60
                  )}h`}
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-4">
              <ReportSummaryCard summary={report.summary} />
              <StudyStatTiles stats={report.stats} />
              <UnrecordedNote count={report.stats.unrecordedCount} />
              <RecoveryCard recovery={report.stats.recovery} />
              <SubjectProgressList subjects={report.stats.subjects} />
              <div className="grid grid-cols-2 gap-3">
                <StatTile label="최대 스트릭" value={`${report.maxStreakDays}일 🔥`} />
              </div>

              {report.durationCorrectionPercent !== null && report.durationCorrectionPercent !== 0 && (
                <div className="flex items-center gap-2 rounded-xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-sm text-slate-700 dark:text-slate-200">
                  <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
                  <p>
                    공부가 예상보다 평균{" "}
                    <span className="font-bold">
                      {Math.abs(report.durationCorrectionPercent)}%{" "}
                      {report.durationCorrectionPercent > 0 ? "더" : "덜"}
                    </span>{" "}
                    걸렸어요. 새로 잡는 공부 시간에 반영하고 있어요.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 다음 행동 버튼은 공유 이미지에 들어가지 않게 캡처 영역 밖에 둔다. */}
        {!loadError && report?.nextAction && (
          <div className="mt-4">
            <NextActionCard action={report.nextAction} />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 px-4 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(PATTERN_ROUTE)}
          className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          학습 패턴 자세히 보기
        </button>
        <button
          type="button"
          onClick={() => router.push(TRANSCRIPT_ROUTE)}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-4 text-base font-bold text-slate-600 dark:text-slate-300"
        >
          수강 기록 · 학점 보기
        </button>
      </div>
    </div>
  );
}
