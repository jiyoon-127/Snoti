"use client";

import { useState } from "react";
import Link from "next/link";
import type { ErrorGroup, RecentError } from "@/app/api/admin/errors/route";

// `/admin/errors` — 참가자 화면에서 자동으로 기록된 오류를 모아 본다(client_errors, 0040).
// 피드백·지표 백오피스와 같은 팀 비밀번호로 들어온다. 많은 사람이 겪은 오류가 위로 온다.
const SOURCE_LABELS: Record<string, string> = {
  voice: "음성 분석",
  "voice-mic": "마이크",
  photo: "사진 분석",
  home: "홈 로딩",
  page: "화면 오류",
  window: "예상 못 한 오류",
  promise: "처리 안 된 요청 실패",
};

const DAY_OPTIONS = [1, 7, 30];

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

function formatKst(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

type ErrorsResponse = { days: number; total: number; isTruncated: boolean; groups: ErrorGroup[]; recent: RecentError[] };

export default function AdminErrorsPage() {
  const [password, setPassword] = useState("");
  const [days, setDays] = useState(7);
  const [result, setResult] = useState<ErrorsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function request(payload: Record<string, unknown>) {
    const response = await fetch("/api/admin/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, ...payload }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body?.error ?? "불러오지 못했어요.");
    return body;
  }

  async function load(nextDays = days, event?: React.FormEvent) {
    event?.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      setResult(await request({ days: nextDays }));
      setDays(nextDays);
    } catch (err) {
      setError(err instanceof Error ? err.message : "불러오지 못했어요.");
    } finally {
      setIsLoading(false);
    }
  }

  async function clearAll() {
    if (!window.confirm("오류 기록을 전부 지울까요? 되돌릴 수 없어요. (파일럿이 끝났을 때 쓰세요)")) return;
    setIsLoading(true);
    setError(null);
    try {
      await request({ action: "clear" });
      setResult(await request({ days }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "지우지 못했어요.");
    } finally {
      setIsLoading(false);
    }
  }

  if (result === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">참가자 오류</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">팀 비밀번호를 입력해주세요</p>
        <form onSubmit={(event) => load(days, event)} className="mt-6 flex w-full max-w-sm flex-col gap-3">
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

  return (
    <div className="flex flex-1 flex-col px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
          참가자 오류 <span className="text-sm font-normal text-slate-400">({result.total}건)</span>
        </h1>
        <div className="flex gap-3 text-sm font-semibold text-sky-600 dark:text-sky-400">
          <Link href="/admin/metrics">지표</Link>
          <Link href="/admin/feedback">피드백</Link>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2">
        {DAY_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            disabled={isLoading}
            onClick={() => load(option)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${
              days === option
                ? "bg-sky-500 text-white"
                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            최근 {option === 1 ? "24시간" : `${option}일`}
          </button>
        ))}
        <button
          type="button"
          disabled={isLoading}
          onClick={() => load(days)}
          className="ml-auto text-xs font-semibold text-slate-500 dark:text-slate-400"
        >
          {isLoading ? "..." : "새로고침"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      {result.isTruncated && (
        <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">오류가 많아서 최근 1000건만 집계했어요.</p>
      )}

      <h2 className="mt-6 text-sm font-bold text-slate-500 dark:text-slate-400">많이 난 오류</h2>
      {result.groups.length === 0 ? (
        <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">이 기간에 기록된 오류가 없어요 🎉</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          {result.groups.map((group) => (
            <div
              key={`${group.source}-${group.message}`}
              className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-rose-50 dark:bg-rose-500/10 px-2 py-0.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                  {sourceLabel(group.source)}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {group.userCount}명 · {group.count}번 · 마지막 {formatKst(group.lastSeenAt)}
                </span>
              </div>
              <p className="mt-2 break-words text-sm text-slate-900 dark:text-slate-50">{group.message}</p>
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                {group.pages.join(", ")} · {group.devices.join(", ")}
              </p>
            </div>
          ))}
        </div>
      )}

      {result.recent.length > 0 && (
        <>
          <h2 className="mt-6 text-sm font-bold text-slate-500 dark:text-slate-400">최근 오류</h2>
          <div className="mt-2 flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
            {result.recent.map((item) => (
              <div key={item.id} className="py-2">
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  {formatKst(item.createdAt)} · {sourceLabel(item.source)} · {item.page} · {item.device}
                </p>
                <p className="mt-0.5 break-words text-sm text-slate-700 dark:text-slate-200">{item.message}</p>
              </div>
            ))}
          </div>
        </>
      )}

      <button
        type="button"
        onClick={clearAll}
        disabled={isLoading}
        className="mt-10 self-start text-xs font-semibold text-slate-400 underline underline-offset-2 dark:text-slate-500"
      >
        오류 기록 전부 지우기 (파일럿 종료 후)
      </button>
    </div>
  );
}
