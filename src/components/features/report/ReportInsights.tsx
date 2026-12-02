"use client";

import Link from "next/link";
import { SparkleIcon } from "@/components/ui/icons";
import { formatMinutesEnglish } from "@/lib/duration";
import type { StudyStats, SubjectStat } from "@/lib/report/studyStats";
import type { ReportNextAction } from "@/lib/supabase/report";

// 이번 주 리포트와 학기 리포트가 같이 쓰는 카드들. 문구는 사람이 아니라 과제에 대해 말하고
// (Kluger & DeNisi, 1996), 점수·등급이나 빨간색 경고는 쓰지 않는다.

export function ReportSummaryCard({ summary }: { summary: string }) {
  return (
    <div className="flex gap-2 rounded-xl bg-sky-50 p-4 text-sm leading-relaxed text-slate-700 dark:bg-sky-500/10 dark:text-slate-200">
      <SparkleIcon className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
      <p>{summary}</p>
    </div>
  );
}

// 돌아본 뒤 바로 할 수 있는 다음 행동 하나 (Li 외, 2010).
export function NextActionCard({ action }: { action: ReportNextAction }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">가장 밀린 과목의 다음 과제</p>
        <p className="mt-0.5 truncate text-sm font-bold text-slate-900 dark:text-slate-50">{action.description}</p>
      </div>
      <Link href={action.href} className="shrink-0 rounded-lg bg-sky-500 px-3 py-2 text-sm font-bold text-white">
        {action.label}
      </Link>
    </div>
  );
}

// "계획의 0%" 같은 비율 대신 시간으로 보여준다(점수처럼 보이지 않게) — "계획 1h 30m 중 50m · 남은 계획 2h".
function subjectDetail(subject: SubjectStat): string {
  const parts: string[] = [];
  if (subject.plannedMinutes > 0) {
    parts.push(`계획 ${formatMinutesEnglish(subject.plannedMinutes)} 중 ${formatMinutesEnglish(subject.executedMinutes)}`);
  }
  if (subject.remainingMinutes > 0) parts.push(`남은 계획 ${formatMinutesEnglish(subject.remainingMinutes)}`);
  return parts.join(" · ");
}

function SubjectRow({ subject }: { subject: SubjectStat }) {
  const detail = subjectDetail(subject);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">{subject.courseName}</span>
        <span className="shrink-0 font-bold text-slate-700 dark:text-slate-200">
          {formatMinutesEnglish(subject.studyMinutes)}
        </span>
      </div>
      {detail && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{detail}</p>}
      {subject.plannedMinutes > 0 && (
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-2 rounded-full bg-sky-400"
            style={{ width: `${Math.max(2, Math.round((subject.executedMinutes / subject.plannedMinutes) * 100))}%` }}
          />
        </div>
      )}
    </div>
  );
}

// 리포트 탭·학기 리포트 공용 — 흰 카드 안에 제목과 과목 막대를 함께 둔다(리포트 카드 모양 통일).
export function SubjectProgressList({ subjects }: { subjects: SubjectStat[] }) {
  // 공부한 시간도, 지나간 계획도, 남은 계획도 없는 과목(예: 1분도 안 된 기록만 있던 과목)은 보여줄 게 없어서 뺀다.
  const visible = subjects.filter(
    (subject) => subject.studyMinutes > 0 || subject.plannedMinutes > 0 || subject.remainingMinutes > 0
  );
  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">과목별 공부</p>
      <div className="mt-3 flex flex-col gap-4">
        {visible.length === 0 && (
          <p className="text-sm text-slate-400 dark:text-slate-500">공부 기록이나 계획이 생기면 과목별로 보여드려요</p>
        )}
        {visible.map((subject) => (
          <SubjectRow key={subject.courseId ?? "none"} subject={subject} />
        ))}
      </div>
    </section>
  );
}

// 학기 리포트 "자세히" — 예전엔 회복 4칸·기록 없는 공부 안내·예상 시간 보정이 각각 다른 모양의 카드라 복잡했다.
// 한 카드에 한 줄씩 모으고, 보여줄 게 없으면 카드째 숨긴다.
export function ReportDetailsCard({
  stats,
  durationCorrectionPercent,
}: {
  stats: StudyStats;
  durationCorrectionPercent: number | null;
}) {
  const { recovery } = stats;
  const rows: { label: string; value: string }[] = [];
  if (recovery.rebalanced > 0) {
    rows.push({
      label: "틀어진 계획 회복",
      value: `다시 배치 ${recovery.rebalanced} · 해냄 ${recovery.done} · 남음 ${recovery.pending} · 못 함 ${recovery.notDone}`,
    });
  }
  if (stats.unrecordedCount > 0) {
    rows.push({
      label: "기록 없는 공부",
      value: `${stats.unrecordedCount}개는 계획 실행에서 뺐어요. 캘린더에서 지난 공부를 눌러 완료로 표시할 수 있어요`,
    });
  }
  if (durationCorrectionPercent !== null && durationCorrectionPercent !== 0) {
    rows.push({
      label: "예상 시간",
      value: `공부가 예상보다 평균 ${Math.abs(durationCorrectionPercent)}% ${
        durationCorrectionPercent > 0 ? "더" : "덜"
      } 걸렸어요. 새로 잡는 공부 시간에 반영하고 있어요`,
    });
  }
  if (rows.length === 0) return null;

  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">자세히</p>
      <div className="mt-3 flex flex-col gap-3">
        {rows.map((row) => (
          <div key={row.label}>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{row.label}</p>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{row.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
