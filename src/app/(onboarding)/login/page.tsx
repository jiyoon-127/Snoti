"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppMark } from "@/components/ui/AppMark";
import { createClient } from "@/lib/supabase/client";

// `/login` — 이메일 계정으로 로그인한다. 회원가입은 `/signup`에서 따로 한다. 예전엔 누구나
// 링크만 열면 자동으로 익명 계정이 만들어져 바로 들어왔는데, 배포 링크를 외부에 공유하면서
// "이메일 로그인 없이는 아무도 못 들어오게" 바꿔달라는 요청으로 proxy.ts가 로그인 안 된 모든
// 요청을 여기로 보내도록 바뀌었다 — 그래서 이 화면이 유일한 입구다.
const HOME_ROUTE = "/home";
const SIGNUP_ROUTE = "/signup";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  // 구글 로그인은 로그인/회원가입 구분이 따로 없다 — 처음 쓰는 사람이면 구글이 돌려준 계정
  // 정보로 자동으로 새 계정을 만들고, 이미 있으면 그냥 로그인된다. 리다이렉트로 구글 로그인
  // 화면에 갔다가 /auth/callback으로 돌아오는 방식이라, 성공 시 이 함수가 끝까지 실행되진 않는다.
  async function handleGoogleLogin() {
    setIsGoogleSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (oauthError) {
        throw new Error(oauthError.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google 로그인을 시작하지 못했어요.");
      setIsGoogleSubmitting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    setIsSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        throw new Error(signInError.message);
      }
      router.push(HOME_ROUTE);
    } catch (err) {
      setError(err instanceof Error ? err.message : "로그인하지 못했어요.");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4">
      <AppMark />
      <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-slate-50">로그인</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">이메일 계정으로 로그인해요</p>

      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={isGoogleSubmitting || isSubmitting}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 py-3.5 text-sm font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-60"
      >
        <svg className="h-4 w-4" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.9 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.6 15.8 18.9 12 24 12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4c-7.4 0-13.8 4.2-17.1 10.3-.2.1-.4.3-.6.4z" />
          <path fill="#4CAF50" d="M24 44c5.5 0 10.4-1.9 14.2-5.1l-6.6-5.3C29.6 35.2 26.9 36 24 36c-5.3 0-9.7-3.1-11.3-7.6l-6.5 5C9.9 39.6 16.4 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.4-2.4 4.5-4.5 6l6.6 5.3C40.5 36.5 44 30.9 44 24c0-1.3-.1-2.7-.4-3.5z" />
        </svg>
        {isGoogleSubmitting ? "연결하는 중..." : "Google로 계속하기"}
      </button>

      <div className="my-4 flex w-full items-center gap-3">
        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
        <span className="text-xs text-slate-400 dark:text-slate-500">또는</span>
        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
      </div>

      <form onSubmit={handleSubmit} className="flex w-full flex-col gap-3">
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="이메일"
          autoComplete="email"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="비밀번호"
          autoComplete="current-password"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />

        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-1 w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSubmitting ? "로그인 중..." : "로그인"}
        </button>
      </form>

      <button
        type="button"
        onClick={() => router.push(SIGNUP_ROUTE)}
        className="mt-4 text-sm font-semibold text-sky-600 dark:text-sky-400"
      >
        계정이 없으신가요? 회원가입
      </button>
    </div>
  );
}
