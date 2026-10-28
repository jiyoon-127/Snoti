"use client";

import { useState } from "react";
import Link from "next/link";
import { TARGETS, type PilotMetrics, type Ratio } from "@/lib/pilot/metrics";

// `/admin/metrics` — 파일럿 지표 백오피스(작업 명세서 #25). README "측정하는 지표" 표의 4개 지표를
// 실제 데이터로 보여준다. 피드백 백오피스와 같은 팀 비밀번호로 들어온다.
function percent(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 1000) / 10}%`;
}

function MetricCard({
  title,
  description,
  value,
  detail,
  target,
  isMet,
}: {
  title: string;
  description: string;
  value: string;
  detail: string;
  target: string;
  isMet: boolean | null;
}) {
  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-bold text-slate-900 dark:text-slate-50">{title}</p>
        {isMet !== null && (
          <span
            className={
              isMet
                ? "shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                : "shrink-0 rounded-full bg-amber-100 dark:bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300"
            }
          >
            {isMet ? "목표 달성" : "목표 미달"}
          </span>
        )}
      </div>
      <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-50">{value}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {detail} · 목표 {target}
      </p>
      <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">{description}</p>
    </div>
  );
}

function ratioDetail(ratio: Ratio, unit: string): string {
  return `${ratio.numerator} / ${ratio.denominator}${unit}`;
}

function meets(rate: number | null, target: number): boolean | null {
  return rate === null ? null : rate >= target;
}

export default function AdminMetricsPage() {
  const [password, setPassword] = useState("");
  const [since, setSince] = useState("");
  const [metrics, setMetrics] = useState<PilotMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(event?: React.FormEvent) {
    event?.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, since: since || null }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body?.error ?? "불러오지 못했어요.");
      }
      setMetrics(body.metrics);
    } catch (err) {
      setError(err instanceof Error ? err.message : "불러오지 못했어요.");
    } finally {
      setIsLoading(false);
    }
  }

  if (metrics === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">파일럿 지표</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">팀 비밀번호를 입력해주세요</p>
        <form onSubmit={load} className="mt-6 flex w-full max-w-sm flex-col gap-3">
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="비밀번호"
            autoFocus
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
          />
          {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
          <button
            type="submit"
            disabled={isLoading || !password}
            className="w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isLoading ? "확인 중..." : "들어가기"}
          </button>
        </form>
      </div>
    );
  }

  const { executionRate, week2Retention, reasonEffectPp, calendarIntegrationRate } = metrics;

  return (
    <div className="flex flex-1 flex-col px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
          파일럿 지표 <span className="text-sm font-normal text-slate-400">(사용자 {metrics.userCount}명)</span>
        </h1>
        <div className="flex gap-3 text-sm font-semibold text-sky-600 dark:text-sky-400">
          <Link href="/admin/errors">오류</Link>
          <Link href="/admin/feedback">피드백 보기</Link>
        </div>
      </div>

      {/* 파일럿 시작 전에 가입한 팀원·지인 테스터를 빼고 보려면 시작일을 넣는다. */}
      <form onSubmit={load} className="mt-4 flex items-center gap-2">
        <label className="text-sm text-slate-500 dark:text-slate-400" htmlFor="since">
          이날 이후 가입자만
        </label>
        <input
          id="since"
          type="date"
          value={since}
          onChange={(event) => setSince(event.target.value)}
          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-50"
        />
        <button
          type="submit"
          disabled={isLoading}
          className="rounded-lg bg-sky-500 px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
        >
          {isLoading ? "..." : "다시 계산"}
        </button>
      </form>
      {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
        실험 그룹 — 이유 보임 {metrics.groupCounts.reasons_shown}명 · 이유 숨김 {metrics.groupCounts.reasons_hidden}명
      </p>

      <div className="mt-4 flex flex-col gap-3">
        <MetricCard
          title="배치 실행률"
          description="AI가 배치한 학습 블록 중, 시간이 이미 지난 것에서 완료 처리된 비율"
          value={percent(executionRate.rate)}
          detail={ratioDetail(executionRate, "블록")}
          target={`${TARGETS.executionRate * 100}% 이상`}
          isMet={meets(executionRate.rate, TARGETS.executionRate)}
        />
        <MetricCard
          title="2주차 재방문율"
          description="가입 8~14일차에 3일 이상 앱을 연 사용자 비율 (가입 후 14일이 지난 사람만 집계)"
          value={percent(week2Retention.rate)}
          detail={ratioDetail(week2Retention, "명")}
          target={`${TARGETS.week2Retention * 100}% 이상`}
          isMet={meets(week2Retention.rate, TARGETS.week2Retention)}
        />
        <MetricCard
          title="배치 이유 노출 효과"
          description={`이유 보임 그룹 실행률 ${percent(executionRate.byGroup.reasons_shown.rate)} − 숨김 그룹 실행률 ${percent(executionRate.byGroup.reasons_hidden.rate)}`}
          value={reasonEffectPp === null ? "—" : `${reasonEffectPp > 0 ? "+" : ""}${reasonEffectPp}%p`}
          detail={`보임 ${ratioDetail(executionRate.byGroup.reasons_shown, "")} · 숨김 ${ratioDetail(executionRate.byGroup.reasons_hidden, "")}`}
          target={`+${TARGETS.reasonEffectPp}%p 이상`}
          isMet={reasonEffectPp === null ? null : reasonEffectPp >= TARGETS.reasonEffectPp}
        />
        <MetricCard
          title="캘린더 통합 사용률"
          description="빠른 입력 중 과목과 무관한(동아리/약속/기타) 항목의 비율"
          value={percent(calendarIntegrationRate.rate)}
          detail={ratioDetail(calendarIntegrationRate, "건")}
          target={`${TARGETS.calendarIntegrationRate * 100}% 이상`}
          isMet={meets(calendarIntegrationRate.rate, TARGETS.calendarIntegrationRate)}
        />
      </div>
    </div>
  );
}
