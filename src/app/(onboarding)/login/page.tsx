"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { AppMark } from "@/components/ui/AppMark";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ResendConfirmationButton } from "@/components/features/auth/ResendConfirmationButton";
import { createClient } from "@/lib/supabase/client";

// `/login` — 이메일 계정으로 로그인한다. 회원가입은 `/signup`에서 따로 한다. 예전엔 누구나
// 링크만 열면 자동으로 익명 계정이 만들어져 바로 들어왔는데, 배포 링크를 외부에 공유하면서
// "이메일 로그인 없이는 아무도 못 들어오게" 바꿔달라는 요청으로 proxy.ts가 로그인 안 된 모든
// 요청을 여기로 보내도록 바뀌었다 — 그래서 이 화면이 유일한 입구다. 튜토리얼이 끝나면 먼저
// 여기로 오고, 로그인이 안 되면 "계정이 없으면 회원가입할까요?" 창으로 /signup에 보낸다.
const HOME_ROUTE = "/home";
const SIGNUP_ROUTE = "/signup";
const FORGOT_PASSWORD_ROUTE = "/forgot-password";

// 입력해둔 이메일이 있으면 다음 화면(회원가입·비밀번호 찾기)에 ?email로 넘겨 다시 안 치게 한다.
function withEmail(route: string, email: string): string {
  const trimmedEmail = email.trim();
  return trimmedEmail ? `${route}?email=${encodeURIComponent(trimmedEmail)}` : route;
}

export default function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const router = useRouter();
  const params = use(searchParams);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  // 가입 확인 메일 링크를 다른 브라우저에서 열면 로그인 세션은 못 만들지만 인증 자체는 끝나 있어서,
  // 콜백이 ?error=confirm으로 돌려보낸다 — 에러가 아니라 "이제 로그인하면 돼요" 안내로 보여준다.
  const notice =
    params.error === "confirm" ? "이메일 인증을 확인했어요. 가입한 이메일과 비밀번호로 로그인해주세요." : null;
  // 이메일 인증이 안 된 계정으로 로그인하면, 그 이메일로 인증 메일을 다시 보낼 수 있게 기억해둔다.
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  // 로그인에 실패했을 때 띄우는 "회원가입할까요?" 창. 어떤 로그인이 실패했는지에 따라 문구만 다르다.
  // 구글 로그인이 실패하면 /auth/callback이 /login?error=google로 돌려보내서, 그때는 처음부터 띄운다.
  const [signupPrompt, setSignupPrompt] = useState<"password" | "google" | null>(
    params.error === "google" ? "google" : null
  );

  function goToSignup() {
    router.push(withEmail(SIGNUP_ROUTE, email));
  }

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
        // type=google을 꼭 붙인다 — 콜백은 type이 없을 때만 "메일 링크용 쿠키"를 보고 판단해서,
        // 비밀번호 재설정 메일을 요청한 직후 구글 로그인을 해도 재설정 화면으로 잘못 가지 않게.
        options: { redirectTo: `${window.location.origin}/auth/callback?type=google` },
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
    setUnconfirmedEmail(null);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        // Supabase는 보안상 "계정이 없음"과 "비밀번호 틀림"을 구분해주지 않고 둘 다
        // invalid_credentials로 돌려준다 — 그래서 창 문구도 두 경우를 함께 안내한다.
        if (signInError.code === "invalid_credentials") {
          setSignupPrompt("password");
          setIsSubmitting(false);
          return;
        }
        if (signInError.code === "email_not_confirmed") {
          setUnconfirmedEmail(email.trim());
          throw new Error("아직 이메일 인증이 안 됐어요. 메일함에서 인증 링크를 눌러주세요.");
        }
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

        <button
          type="button"
          onClick={() => router.push(withEmail(FORGOT_PASSWORD_ROUTE, email))}
          className="self-end text-xs font-semibold text-slate-500 dark:text-slate-400"
        >
          비밀번호를 잊으셨나요?
        </button>

        {notice && !error && <p className="text-sm text-emerald-600 dark:text-emerald-400">{notice}</p>}
        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        {unconfirmedEmail && <ResendConfirmationButton email={unconfirmedEmail} />}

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

      {signupPrompt && (
        <ConfirmDialog
          title={signupPrompt === "google" ? "Google 로그인을 하지 못했어요" : "로그인하지 못했어요"}
          message={
            signupPrompt === "google"
              ? "아직 계정이 없다면 회원가입할까요?"
              : "이메일이나 비밀번호가 맞지 않아요.\n아직 계정이 없다면 회원가입할까요?\n(비밀번호가 기억나지 않으면 '아니요' 후 '비밀번호를 잊으셨나요?'를 눌러주세요)"
          }
          confirmLabel="예, 회원가입"
          cancelLabel="아니요"
          onConfirm={goToSignup}
          onCancel={() => {
            setSignupPrompt(null);
            // 주소에 ?error=google이 남아 있으면 새로고침할 때 창이 또 뜨니 지워준다.
            if (params.error === "google") router.replace("/login");
          }}
        />
      )}
    </div>
  );
}
