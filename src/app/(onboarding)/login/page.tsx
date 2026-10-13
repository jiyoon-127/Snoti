"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppMark } from "@/components/ui/AppMark";
import { createClient } from "@/lib/supabase/client";

// `/login` — 이메일 계정으로 로그인하거나(이미 만든 계정), 처음 오는 사람은 회원가입으로 바로
// 이메일 계정을 만든다. 예전엔 누구나 링크만 열면 자동으로 익명 계정이 만들어져 바로 들어왔는데,
// 배포 링크를 외부에 공유하면서 "이메일 로그인 없이는 아무도 못 들어오게" 바꿔달라는 요청으로
// proxy.ts가 로그인 안 된 모든 요청을 여기로 보내도록 바뀌었다 — 그래서 이 화면이 유일한 입구다.
const HOME_ROUTE = "/home";
const MIN_PASSWORD_LENGTH = 6;

type Mode = "login" | "signup";

function LoginForm({ initialMode }: { initialMode: Mode }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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

    if (mode === "signup" && password.length < MIN_PASSWORD_LENGTH) {
      setError(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상으로 입력해주세요.`);
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = createClient();

      if (mode === "login") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          throw new Error(signInError.message);
        }
        router.push(HOME_ROUTE);
        return;
      }

      // 회원가입 — 기존 익명 계정을 "승격"하는 게 아니라(지금은 로그인 전이라 세션 자체가 없음)
      // 처음부터 새 이메일 계정을 만든다(settings.tsx의 updateUser 승격 방식과는 다름).
      // 이름은 options.data(user_metadata)로 같이 넘겨서, handle_new_user 트리거(0028)가
      // profiles 행을 만드는 바로 그 시점에 display_name을 채우게 한다 — "이메일 확인"이 켜져
      // 있으면 가입 직후엔 세션이 없어서 클라이언트에서 따로 updateDisplayName을 호출할 수
      // 없는데, 트리거 쪽에서 처리하면 이 경우에도 이름이 비지 않는다.
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { display_name: name.trim() || undefined } },
      });
      if (signUpError) {
        throw new Error(signUpError.message);
      }

      // 이메일 확인이 꺼져 있으면 가입 즉시 세션이 생겨서 바로 들어갈 수 있고, 켜져 있으면
      // 메일함의 링크를 눌러야 한다 — 응답에 세션이 있는지로 구분한다.
      if (data.session) {
        router.push(HOME_ROUTE);
        return;
      }
      setNotice("확인 이메일을 보냈어요. 메일함에서 링크를 눌러 가입을 완료해주세요.");
      setIsSubmitting(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : mode === "login" ? "로그인하지 못했어요." : "회원가입하지 못했어요."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4">
      <AppMark />
      <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-slate-50">
        {mode === "login" ? "로그인" : "회원가입"}
      </h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        {mode === "login" ? "이메일 계정으로 로그인해요" : "이메일로 새 계정을 만들어요"}
      </p>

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

      <div className="flex w-full gap-2">
        {(["login", "signup"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => {
              setMode(option);
              setError(null);
              setNotice(null);
            }}
            className={
              mode === option
                ? "flex-1 rounded-full bg-sky-100 dark:bg-sky-500/15 py-2.5 text-sm font-bold text-sky-700 dark:text-sky-300"
                : "flex-1 rounded-full border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-500 dark:text-slate-400"
            }
          >
            {option === "login" ? "로그인" : "회원가입"}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex w-full flex-col gap-3">
        {mode === "signup" && (
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="이름 (선택)"
            autoComplete="name"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
          />
        )}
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
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />

        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        {notice && <p className="text-sm text-emerald-600 dark:text-emerald-400">{notice}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-1 w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSubmitting
            ? mode === "login"
              ? "로그인 중..."
              : "가입 중..."
            : mode === "login"
              ? "로그인"
              : "회원가입"}
        </button>
      </form>
    </div>
  );
}

// 워크스루 마지막처럼 "?mode=signup"으로 넘어온 경우 회원가입 탭이 기본으로 선택되게 한다.
// 워크스루→로그인 이동은 router.push로 같은 /login 경로를 쿼리만 바꿔서 가는 클라이언트
// 내비게이션이라 LoginForm이 새로 마운트되지 않는다 — key에 초기 모드를 넣어서, 쿼리가 바뀌면
// React가 일부러 새 인스턴스로 다시 마운트하게 만든다(state를 effect로 억지로 동기화하는
// 대신, "key로 상태 초기화하기" 패턴).
function LoginPageInner() {
  const searchParams = useSearchParams();
  const initialMode: Mode = searchParams.get("mode") === "signup" ? "signup" : "login";
  return <LoginForm key={initialMode} initialMode={initialMode} />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}
