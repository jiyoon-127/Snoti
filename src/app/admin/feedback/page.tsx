"use client";

import { useState } from "react";
import Link from "next/link";

// `/admin/feedback` — 팀 전용 피드백 백오피스. 설정 화면 "피드백 보내기"로 들어온 글은 지금까지
// Supabase 대시보드에서 SQL로 직접 확인해야 했는데, 매번 그렇게 보기 번거롭다는 이야기가 나와서
// 만들었다. 정식 로그인 사용자만 이 경로 자체에 올 수 있고(proxy.ts), 그 위에 비밀번호 하나를
// 더 걸어서 팀만 들어오게 했다 — 역할 기반 권한 시스템은 지금 규모엔 과하다고 판단한 가벼운 버전.
type FeedbackItem = {
  id: string;
  message: string;
  pagePath: string | null;
  createdAt: string;
  authorName: string;
  isChecked: boolean;
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

type Tab = "all" | "unchecked" | "checked";
const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "unchecked", label: "미완료" },
  { key: "checked", label: "완료" },
];

export default function AdminFeedbackPage() {
  const [password, setPassword] = useState("");
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("all");

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body?.error ?? "불러오지 못했어요.");
      }
      setItems(body.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "불러오지 못했어요.");
    } finally {
      setIsLoading(false);
    }
  }

  // 낙관적으로 먼저 체크 상태를 바꾸고, 실패하면 되돌린다 — 매번 전체 목록을 다시 안 불러와도 되게.
  async function toggleChecked(item: FeedbackItem) {
    const nextChecked = !item.isChecked;
    setTogglingId(item.id);
    setItems((current) =>
      (current ?? []).map((row) => (row.id === item.id ? { ...row, isChecked: nextChecked } : row))
    );
    try {
      const response = await fetch("/api/admin/feedback", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, id: item.id, isChecked: nextChecked }),
      });
      if (!response.ok) {
        throw new Error();
      }
    } catch {
      setItems((current) =>
        (current ?? []).map((row) => (row.id === item.id ? { ...row, isChecked: item.isChecked } : row))
      );
    } finally {
      setTogglingId(null);
    }
  }

  if (items === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">피드백 백오피스</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">팀 비밀번호를 입력해주세요</p>
        <form onSubmit={handleSubmit} className="mt-6 flex w-full max-w-sm flex-col gap-3">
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

  const uncheckedCount = items.filter((item) => !item.isChecked).length;
  const checkedCount = items.length - uncheckedCount;
  const tabCount = (key: Tab) => (key === "all" ? items.length : key === "unchecked" ? uncheckedCount : checkedCount);
  const filteredItems = items.filter((item) =>
    tab === "all" ? true : tab === "unchecked" ? !item.isChecked : item.isChecked
  );

  return (
    <div className="flex flex-1 flex-col px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
          피드백 백오피스 <span className="text-sm font-normal text-slate-400">({items.length}건)</span>
        </h1>
        <Link href="/admin/metrics" className="text-sm font-semibold text-sky-600 dark:text-sky-400">
          파일럿 지표
        </Link>
      </div>

      {/* 아래 탭바(친구/홈/학기/리포트)처럼 화면 자체가 바뀌는 느낌이 아니라, 같은 화면 안에서
          목록만 바로 바뀌는 "위쪽 탭" 느낌을 원한다는 피드백으로, 페이지 이동 없이 클라이언트에서
          items를 그대로 필터링만 한다(서버에 다시 요청하지 않음). */}
      <div className="mt-4 flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={
              tab === t.key
                ? "flex-1 rounded-full bg-sky-100 dark:bg-sky-500/15 py-2 text-sm font-bold text-sky-700 dark:text-sky-300"
                : "flex-1 rounded-full border border-slate-200 dark:border-slate-700 py-2 text-sm font-semibold text-slate-500 dark:text-slate-400"
            }
          >
            {t.label} ({tabCount(t.key)})
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {filteredItems.length === 0 && (
          <p className="text-sm text-slate-400 dark:text-slate-500">
            {tab === "all" ? "아직 들어온 피드백이 없어요." : tab === "unchecked" ? "미완료 피드백이 없어요." : "완료한 피드백이 없어요."}
          </p>
        )}
        {filteredItems.map((item) => (
          <div
            key={item.id}
            className={
              item.isChecked
                ? "flex gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-4 opacity-60"
                : "flex gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
            }
          >
            <button
              type="button"
              onClick={() => toggleChecked(item)}
              disabled={togglingId === item.id}
              aria-label={item.isChecked ? "확인 안 함으로 표시" : "확인함으로 표시"}
              aria-pressed={item.isChecked}
              className={
                item.isChecked
                  ? "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-sky-500 text-white disabled:opacity-60"
                  : "mt-0.5 h-5 w-5 shrink-0 rounded-md border-2 border-slate-300 dark:border-slate-600 disabled:opacity-60"
              }
            >
              {item.isChecked && (
                <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none">
                  <path d="M3 8l3.5 3.5L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
            <div className="min-w-0 flex-1">
              <p
                className={
                  item.isChecked
                    ? "whitespace-pre-wrap text-sm text-slate-500 dark:text-slate-400 line-through"
                    : "whitespace-pre-wrap text-sm text-slate-900 dark:text-slate-50"
                }
              >
                {item.message}
              </p>
              <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                {item.authorName} · {formatDate(item.createdAt)}
                {item.pagePath ? ` · ${item.pagePath}` : ""}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
