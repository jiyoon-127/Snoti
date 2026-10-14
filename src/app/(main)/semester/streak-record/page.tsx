"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { StreakHeatmap } from "@/components/features/streak/StreakHeatmap";
import { ChevronLeftIcon, FlameIcon, SparkleIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import { loadSemester, effectiveSemesterLabel } from "@/lib/supabase/semesters";
import { loadStreakRecord, type StreakRecordData } from "@/lib/supabase/streak";

// `/semester/streak-record` — 스트릭 기록 (ui_designs/32_streak_record.png)
const BACK_ROUTE = "/home/streak";

export default function StreakRecordPage() {
  const router = useRouter();
  const [record, setRecord] = useState<StreakRecordData | null>(null);
  const [semesterLabel, setSemesterLabel] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const semester = await loadSemester(supabase);
        if (!semester) {
          if (!cancelled) setLoadError("먼저 학기 시작일/종료일을 등록해주세요.");
          return;
        }
        if (!cancelled) setSemesterLabel(effectiveSemesterLabel(semester));
        const result = await loadStreakRecord(supabase, semester);
        if (!cancelled) setRecord(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "기록을 불러오지 못했어요."
          );
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!loadError && record === null) {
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
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">스트릭 기록</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{semesterLabel}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {record && (
          <>
            <div className="relative overflow-hidden rounded-xl bg-emerald-50 dark:bg-emerald-500/10 p-6 text-center">
              <FlameIcon className="absolute -right-2 -top-2 h-24 w-24 text-emerald-100" />
              <p className="relative text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                최대 연속 학습
              </p>
              <p className="relative mt-1 text-5xl font-bold text-slate-900 dark:text-slate-50">
                {record.maxStreakDays}
                <span className="text-2xl text-emerald-600 dark:text-emerald-400">일</span>
              </p>
              <p className="relative mt-2 text-sm text-emerald-700 dark:text-emerald-300">
                총 {record.totalActiveDays}일 활동 · 끊긴 횟수 {record.breakCount}회
              </p>
            </div>

            <p className="mt-6 text-sm font-semibold text-slate-500 dark:text-slate-400">
              한 학기 학습 활동
            </p>
            <div className="mt-2">
              <StreakHeatmap weeks={record.weeks} />
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-sm text-slate-700 dark:text-slate-200">
              <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
              중간에 끊긴 적도 있지만 다시 이어갔어요.{" "}
              <span className="font-bold">{record.totalActiveDays}일</span> 활동했어요.
            </div>
          </>
        )}
      </div>
    </div>
  );
}
