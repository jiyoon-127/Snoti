"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { AppMark } from "@/components/ui/AppMark";
import { createClient } from "@/lib/supabase/client";
import { sendPasswordResetEmail } from "@/lib/supabase/authEmails";

// `/forgot-password` — 비밀번호 재설정 메일을 보낸다. 메일 속 링크를 누르면 /auth/callback을 거쳐
// 로그인된 상태로 /reset-password에 도착해서 새 비밀번호를 정한다. 로그인 화면의
// "비밀번호를 잊으셨나요?"에서 입력해둔 이메일을 ?email로 넘겨받아 채워준다.
// 링크가 만료됐거나 다른 브라우저에서 열려 실패하면 콜백이 ?error=expired로 돌려보낸다.
const LOGIN_ROUTE = "/login";

export default function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; error?: string }>;
}) {
  const router = useRouter();
  const params = use(searchParams);
  const [email, setEmail] = useState(params.email ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    params.error === "expired"
      ? "링크가 만료됐거나 다른 브라우저에서 열렸어요. 메일을 다시 받아서, 이 브라우저에서 링크를 열어주세요."
      : null
  );
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("이메일을 입력해주세요.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await sendPasswordResetEmail(createClient(), trimmedEmail);
      setSentTo(trimmedEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "메일을 보내지 못했어요.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4">
      <AppMark />
      <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-slate-50">비밀번호 찾기</h1>
      <p className="mt-1 text-center text-sm text-slate-500 dark:text-slate-400">
        가입한 이메일로 비밀번호를 새로 정하는 링크를 보내드려요
      </p>

      {sentTo ? (
        <div className="mt-6 w-full rounded-xl bg-emerald-50 px-4 py-4 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
          <p className="font-semibold">{sentTo}</p>
          <p className="mt-1">
            가입된 이메일이라면 곧 메일이 도착해요. 메일 속 링크를 <b>이 브라우저에서</b> 열어주세요. 안 보이면
            스팸함도 확인해주세요.
          </p>
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="mt-3 text-sm font-semibold text-emerald-700 underline underline-offset-2 dark:text-emerald-400"
          >
            다른 이메일로 다시 보내기
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 flex w-full flex-col gap-3">
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="이메일"
            autoComplete="email"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
          />

          {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-1 w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
          >
            {isSubmitting ? "보내는 중..." : "재설정 메일 보내기"}
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => router.push(LOGIN_ROUTE)}
        className="mt-4 text-sm font-semibold text-sky-600 dark:text-sky-400"
      >
        로그인으로 돌아가기
      </button>
    </div>
  );
}
