"use client";

import { useState } from "react";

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
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

export default function AdminFeedbackPage() {
  const [password, setPassword] = useState("");
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="flex flex-1 flex-col px-4 py-6">
      <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
        피드백 백오피스 <span className="text-sm font-normal text-slate-400">({items.length}건)</span>
      </h1>

      <div className="mt-4 flex flex-col gap-3">
        {items.length === 0 && (
          <p className="text-sm text-slate-400 dark:text-slate-500">아직 들어온 피드백이 없어요.</p>
        )}
        {items.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <p className="whitespace-pre-wrap text-sm text-slate-900 dark:text-slate-50">{item.message}</p>
            <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
              {item.authorName} · {formatDate(item.createdAt)}
              {item.pagePath ? ` · ${item.pagePath}` : ""}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
