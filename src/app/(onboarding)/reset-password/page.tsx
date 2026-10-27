"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppMark } from "@/components/ui/AppMark";
import { createClient } from "@/lib/supabase/client";

// `/reset-password` — 비밀번호 재설정 메일의 링크로 들어오면 /auth/callback이 로그인 세션을
// 만들어준 뒤 여기로 보낸다. 이미 로그인된 상태라 새 비밀번호만 받아서 바꾸면 된다.
// 세션 없이 직접 주소를 치고 들어오면 proxy.ts가 /login으로 돌려보낸다.
const HOME_ROUTE = "/home";
const MIN_PASSWORD_LENGTH = 6;

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상으로 입력해주세요.`);
      return;
    }
    if (password !== passwordConfirm) {
      setError("두 비밀번호가 서로 달라요.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        if (updateError.code === "same_password") {
          throw new Error("예전과 다른 비밀번호로 정해주세요.");
        }
        if (updateError.code === "weak_password") {
          throw new Error("비밀번호가 너무 쉬워요. 더 길게, 또는 숫자·기호를 섞어주세요.");
        }
        throw new Error(updateError.message);
      }
      router.replace(HOME_ROUTE);
    } catch (err) {
      setError(err instanceof Error ? err.message : "비밀번호를 바꾸지 못했어요.");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4">
      <AppMark />
      <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-slate-50">새 비밀번호 정하기</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">앞으로 로그인할 때 쓸 비밀번호예요</p>

      <form onSubmit={handleSubmit} className="mt-6 flex w-full flex-col gap-3">
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={`새 비밀번호 (${MIN_PASSWORD_LENGTH}자 이상)`}
          autoComplete="new-password"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />
        <input
          type="password"
          value={passwordConfirm}
          onChange={(event) => setPasswordConfirm(event.target.value)}
          placeholder="새 비밀번호 한 번 더"
          autoComplete="new-password"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />

        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-1 w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSubmitting ? "바꾸는 중..." : "비밀번호 바꾸기"}
        </button>
      </form>
    </div>
  );
}
