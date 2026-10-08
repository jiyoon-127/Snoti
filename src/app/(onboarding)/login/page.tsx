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

      <div className="mt-6 flex w-full gap-2">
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
