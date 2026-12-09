"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FocusHeatmap } from "@/components/features/report/FocusHeatmap";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { loadSemester, type SemesterInput } from "@/lib/supabase/semesters";
import {
  loadFocusHistory,
  buildFocusHeatmapWeeks,
  loadCompletedBlocksForDate,
  semesterProgressLabel,
  type FocusHistory,
  type CompletedBlockDetail,
} from "@/lib/supabase/report";
import { toDateLabel, toTimeRangeLabel } from "@/lib/scheduling/format";
import { formatMinutesEnglish } from "@/lib/duration";

// `/report/history` — 공부 히스토리 (스펙 #14)
const BACK_ROUTE = "/report";

export default function FocusHistoryPage() {
  const router = useRouter();
  const [semester, setSemester] = useState<SemesterInput | null>(null);
  const [headerLabel, setHeaderLabel] = useState<string | null>(null);
  const [history, setHistory] = useState<FocusHistory | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedDetails, setSelectedDetails] = useState<CompletedBlockDetail[] | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const loadedSemester = await loadSemester(supabase);

        if (!loadedSemester) {
          if (!cancelled) setLoadError("먼저 학기 시작일/종료일을 등록해주세요.");
          return;
        }

        if (!cancelled) {
          setSemester(loadedSemester);
          setHeaderLabel(semesterProgressLabel(loadedSemester));
        }

        const result = await loadFocusHistory(supabase, loadedSemester);
        if (!cancelled) setHistory(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "기록을 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSelectDate(date: string) {
    setSelectedDate(date);
    setSelectedDetails(null);
    setDetailError(null);
    try {
      const supabase = createClient();
      const details = await loadCompletedBlocksForDate(supabase, date);
      setSelectedDetails(details);
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "그 날의 기록을 불러오지 못했어요.");
    }
  }

  const weeks = semester && history ? buildFocusHeatmapWeeks(semester, history) : null;

  if (!loadError && !weeks) {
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
          onClick={() => router.push(BACK_ROUTE)}
          aria-label="뒤로"
          className="text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">공부 히스토리</h1>
          {headerLabel && (
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{headerLabel}</p>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {weeks && (
          <>
            <FocusHeatmap weeks={weeks} selectedDate={selectedDate} onSelectDate={handleSelectDate} />

            {selectedDate && (
              <div className="mt-6">
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  {toDateLabel(`${selectedDate}T12:00:00+09:00`)} 공부 기록
                </p>

                {detailError && (
                  <div className="mt-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
                    {detailError}
                  </div>
                )}

                {!detailError && selectedDetails === null && (
                  <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">불러오는 중...</p>
                )}

                {!detailError && selectedDetails !== null && selectedDetails.length === 0 && (
                  <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">
                    이 날은 공부한 기록이 없어요.
                  </p>
                )}

                {!detailError && selectedDetails !== null && selectedDetails.length > 0 && (
                  <div className="mt-2 flex flex-col gap-2">
                    {selectedDetails.map((detail) => (
                      <div
                        key={detail.id}
                        className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800 p-4"
                      >
                        <div>
                          <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                            {detail.title}
                          </p>
                          <p className="text-sm text-slate-500 dark:text-slate-400">
                            {toTimeRangeLabel(detail.startsAt, detail.endsAt)}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold text-sky-600 dark:text-sky-400">
                          {formatMinutesEnglish(detail.actualMinutes)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
