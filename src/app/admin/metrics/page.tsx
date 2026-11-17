"use client";

import { useState } from "react";
import Link from "next/link";
import { TARGETS, type MeasurementMetrics, type PilotMetrics, type Ratio } from "@/lib/pilot/metrics";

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

const TRIGGER_LABELS: Record<string, string> = {
  missed: "못 한 공부",
  appointment: "약속 생김(사전)",
  deadline_change: "마감 변경",
  conflict: "일정 겹침",
  incomplete: "집중 모드 미완료",
  deadline_squeeze: "마감 임박(덜 급한 공부 미루기)",
  restore_conflict: "휴강 되돌리기(겹친 공부 옮기기)",
};
const CHOICE_LABELS: Record<string, string> = {
  rebalanced: "다시 배치",
  manual: "직접 시간 골라 옮김",
  moved_study: "공부 옮김",
  moved: "마감 전으로 옮김",
  dismissed: "그냥 두기",
  appointment_only: "약속만 추가",
  kept: "그대로 두기",
  skipped: "닫음(안 옮김)",
  completed: "앱 없이 완료",
};

function SmallStat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-50">{value}</p>
      {note && <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{note}</p>}
    </div>
  );
}

// 검증 계획 2·6절의 측정 보완 지표(0043). 목표 판정 없이 값만 보여준다 — 해석은 분석 단계에서 한다.
function MeasurementSection({ measurement }: { measurement: MeasurementMetrics }) {
  const { studyExecution: execution, aiAcceptance, rebalance, alerts } = measurement;
  return (
    <div className="mt-8">
      <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">측정 보완 지표</h2>
      <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
        시간이 지난 공부 블록 기준. 즉석 집중 기록은 미리 계획한 공부가 아니라 뺐다. 다시 배치되어 대체된 공부는
        실제로 한 만큼만 계획으로 센다(리포트와 같은 계산).
      </p>

      <h3 className="mt-4 text-sm font-semibold text-slate-600 dark:text-slate-300">학습 이행률 (분 기준)</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <SmallStat
          label="이행률 (미기록 제외)"
          value={percent(execution.recordedRate)}
          note={`${execution.executedMinutes} / ${execution.plannedMinutes - execution.unrecordedMinutes}분`}
        />
        <SmallStat label="이행률 (미기록 = 안 함)" value={percent(execution.overallRate)} note="보수적인 값" />
        <SmallStat
          label="미기록 비율"
          value={percent(execution.unrecordedShare)}
          note={`${execution.unrecordedMinutes}분이 아무 표시 없이 지나감`}
        />
        <SmallStat label="사용자별 이행률 중앙값" value={percent(execution.userMedianRate)} />
        <SmallStat label="집중 모드 완료만 센 이행률" value={percent(execution.focusOnlyRate)} note="앱 없이 완료는 자기보고" />
        <SmallStat
          label="완료 방식"
          value={`${execution.completedByMethod.focus} / ${execution.completedByMethod.manual}`}
          note={`집중 모드 / 앱 없이 완료${
            execution.completedByMethod.unknown > 0 ? ` · 구분 전 ${execution.completedByMethod.unknown}` : ""
          }`}
        />
      </div>

      <h3 className="mt-4 text-sm font-semibold text-slate-600 dark:text-slate-300">AI 추천 수용률</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <SmallStat
          label="원안 그대로 둔 비율"
          value={percent(aiAcceptance.rate)}
          note={`${aiAcceptance.numerator} / ${aiAcceptance.denominator}블록`}
        />
        <SmallStat
          label="직접 고친 블록"
          value={`${aiAcceptance.denominator - aiAcceptance.numerator}개`}
          note={`옮김 ${aiAcceptance.moved} · 나눔 ${aiAcceptance.split} · 지움 ${aiAcceptance.deleted}`}
        />
      </div>

      <h3 className="mt-4 text-sm font-semibold text-slate-600 dark:text-slate-300">재조정 선택</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <SmallStat
          label="재조정 수락률"
          value={percent(rebalance.acceptance.rate)}
          note={`${rebalance.acceptance.numerator} / ${rebalance.acceptance.denominator}회 (앱 없이 완료 제외)`}
        />
      </div>
      {Object.keys(rebalance.byTrigger).length > 0 && (
        <div className="mt-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-sm">
          {Object.entries(rebalance.byTrigger).map(([trigger, choices]) => (
            <p key={trigger} className="text-slate-600 dark:text-slate-300">
              <span className="font-semibold">{TRIGGER_LABELS[trigger] ?? trigger}</span>{" "}
              {Object.entries(choices)
                .map(([choice, count]) => `${CHOICE_LABELS[choice] ?? choice} ${count}`)
                .join(" · ")}
            </p>
          ))}
        </div>
      )}

      <h3 className="mt-4 text-sm font-semibold text-slate-600 dark:text-slate-300">집중 시작 알림</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <SmallStat
          label="반응률"
          value={percent(alerts.responseRate.rate)}
          note={`${alerts.responseRate.numerator} / ${alerts.responseRate.denominator}건`}
        />
        <SmallStat
          label="이행률: 알림 간 / 안 간 블록"
          value={`${percent(alerts.alertedBlocksRate)} / ${percent(alerts.notAlertedBlocksRate)}`}
          note="관찰 비교 — 인과로 보지 않는다"
        />
      </div>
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
  const [measurement, setMeasurement] = useState<MeasurementMetrics | null>(null);
  const [measurementError, setMeasurementError] = useState<string | null>(null);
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
      setMeasurement(body.measurement ?? null);
      setMeasurementError(body.measurementError ?? null);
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

  const { executionRate, week2Retention, calendarIntegrationRate } = metrics;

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

      {/* 시작일을 넣으면 그날 이후 데이터만 세고, 익명 계정과 팀원·테스트 계정(route.ts의 제외 목록)을 뺀다. */}
      <form onSubmit={load} className="mt-4 flex items-center gap-2">
        <label className="text-sm text-slate-500 dark:text-slate-400" htmlFor="since">
          이날 이후 데이터만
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
          description={
            since
              ? "시작일 기준 8~14일차에 3일 이상 앱을 연 사용자 비율 (시작일 후 14일이 지나야 집계)"
              : "가입 8~14일차에 3일 이상 앱을 연 사용자 비율 (가입 후 14일이 지난 사람만 집계)"
          }
          value={percent(week2Retention.rate)}
          detail={ratioDetail(week2Retention, "명")}
          target={`${TARGETS.week2Retention * 100}% 이상`}
          isMet={meets(week2Retention.rate, TARGETS.week2Retention)}
        />
        {/* "배치 이유 노출 효과"(A/B 실험) 카드는 실험을 접으면서 뺐다 — 파일럿 규모로는 그룹 차이를
            확인하기 어렵다. 계산(computePilotMetrics의 byGroup·reasonEffectPp)은 남아 있다. */}
        <MetricCard
          title="캘린더 통합 사용률"
          description="빠른 입력 중 과목과 무관한(동아리/약속/기타) 항목의 비율"
          value={percent(calendarIntegrationRate.rate)}
          detail={ratioDetail(calendarIntegrationRate, "건")}
          target={`${TARGETS.calendarIntegrationRate * 100}% 이상`}
          isMet={meets(calendarIntegrationRate.rate, TARGETS.calendarIntegrationRate)}
        />
      </div>

      {measurement && <MeasurementSection measurement={measurement} />}
      {measurementError && <p className="mt-6 text-sm text-amber-600 dark:text-amber-400">{measurementError}</p>}
    </div>
  );
}
