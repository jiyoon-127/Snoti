"use client";

import { useRouter } from "next/navigation";
import { SubjectHoursBar } from "@/components/features/report/SubjectHoursBar";
import { StatTile } from "@/components/features/schedule/StatTile";
import { SparkleIcon } from "@/components/ui/icons";

// `/semester/report` — 한 학기 리포트 (ui_designs/21_report.png)
const TOTAL_HOURS = 214;
const DAILY_AVERAGE_LABEL = "1h 47m";
const LAST_SEMESTER_DELTA_LABEL = "+38h";
const MAX_STREAK_DAYS = 27;
const COMPLETION_RATE_PERCENT = 87;
const PATTERN_ROUTE = "/semester/report/pattern";

const SUBJECT_HOURS = [
  { label: "자료구조", hours: 78, colorClass: "bg-rose-400", textColorClass: "text-rose-500 dark:text-rose-400" },
  { label: "경제학", hours: 62, colorClass: "bg-orange-400", textColorClass: "text-orange-500 dark:text-orange-400" },
  { label: "미적분", hours: 44, colorClass: "bg-violet-400", textColorClass: "text-violet-500 dark:text-violet-400" },
  { label: "심리학", hours: 30, colorClass: "bg-emerald-400", textColorClass: "text-emerald-500 dark:text-emerald-400" },
];

const MAX_SUBJECT_HOURS = Math.max(...SUBJECT_HOURS.map((s) => s.hours));

export default function SemesterReportPage() {
  const router = useRouter();

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-6 pt-6">
        <p className="text-sm font-semibold text-sky-500 dark:text-sky-400">2026년 1학기 마감</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">한 학기 리포트</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div
          className="rounded-2xl p-6 text-center"
          style={{
            background: "linear-gradient(135deg, #dbeefe 0%, #dcfce7 100%)",
          }}
        >
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">총 학습 시간</p>
          <p className="mt-1 text-5xl font-bold text-slate-900 dark:text-slate-50">
            {TOTAL_HOURS}
            <span className="text-2xl text-slate-600 dark:text-slate-300">시간</span>
          </p>
          <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">
            하루 평균 {DAILY_AVERAGE_LABEL} · 지난 학기 {LAST_SEMESTER_DELTA_LABEL}
          </p>
        </div>

        <p className="mt-6 text-sm font-semibold text-slate-500 dark:text-slate-400">
          과목별 학습 시간
        </p>
        <div className="mt-2 flex flex-col gap-4 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
          {SUBJECT_HOURS.map((subject) => (
            <SubjectHoursBar
              key={subject.label}
              label={subject.label}
              hours={subject.hours}
              maxHours={MAX_SUBJECT_HOURS}
              colorClass={subject.colorClass}
              textColorClass={subject.textColorClass}
            />
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <StatTile label="최대 스트릭" value={`${MAX_STREAK_DAYS}일 🔥`} />
          <StatTile label="완료율" value={`${COMPLETION_RATE_PERCENT}%`} />
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-sky-50 dark:bg-sky-500/10 px-4 py-3 text-sm text-slate-700 dark:text-slate-200">
          <SparkleIcon className="h-4 w-4 shrink-0 text-sky-400" />
          예상보다 평균 <span className="font-bold">12% 더</span> 걸렸어요. 다음
          학기에 반영
        </div>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(PATTERN_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          학습 패턴 자세히 보기
        </button>
      </div>
    </div>
  );
}
