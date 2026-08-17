"use client";

import { useRouter } from "next/navigation";
import { MonthCalendar } from "@/components/features/semester/MonthCalendar";
import { SubjectSummaryCard } from "@/components/features/semester/SubjectSummaryCard";
import { MAY_WEEKS, CALENDAR_LEGEND } from "@/components/features/semester/mockCalendar";

// `/semester` — 학기 개요 (ui_designs/04_semester_overview.png)
const SEMESTER_LABEL = "2026년 1학기";
const SUMMARY_LABEL = "4과목 · 시험 6 · 과제 12";
const HOME_ROUTE = "/home";
const REPORT_ROUTE = "/semester/report";

const SUBJECTS = [
  { name: "자료구조", summary: "시험2 · 과제3", colorClass: "bg-rose-100" },
  { name: "경제학", summary: "시험2 · 과제4", colorClass: "bg-amber-100", href: "/exam/plan" },
  { name: "심리학", summary: "시험1 · 발표2", colorClass: "bg-emerald-100" },
  { name: "미적분", summary: "시험2 · 과제3", colorClass: "bg-violet-100" },
];

export default function SemesterOverviewPage() {
  const router = useRouter();

  return (
    <div className="flex flex-1 flex-col">
      <div className="px-6 pt-6">
        <h1 className="text-2xl font-bold text-slate-900">{SEMESTER_LABEL}</h1>
        <p className="mt-1 text-sm text-slate-500">{SUMMARY_LABEL}</p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <MonthCalendar
          monthLabel="5월"
          legendHint="시험·과제·마감"
          weeks={MAY_WEEKS}
          legend={CALENDAR_LEGEND}
        />

        <div className="mt-4 grid grid-cols-2 gap-3">
          {SUBJECTS.map((subject) => (
            <SubjectSummaryCard
              key={subject.name}
              name={subject.name}
              summary={subject.summary}
              colorClass={subject.colorClass}
              onClick={subject.href ? () => router.push(subject.href) : undefined}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => router.push(REPORT_ROUTE)}
          className="mt-4 text-sm font-semibold text-sky-600"
        >
          한 학기 리포트 보기 →
        </button>
      </div>

      <div className="px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={() => router.push(HOME_ROUTE)}
          className="w-full rounded-2xl bg-sky-500 py-4 text-base font-bold text-white"
        >
          학기 일정 확정
        </button>
      </div>
    </div>
  );
}
