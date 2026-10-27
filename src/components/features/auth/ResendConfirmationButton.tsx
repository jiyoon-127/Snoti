"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { resendSignupConfirmation } from "@/lib/supabase/authEmails";

// "인증 메일 다시 보내기" 버튼 — 로그인 화면(이메일 인증 안 됨 에러)과 회원가입 직후 화면에서 쓴다.
// Supabase가 같은 주소로 60초에 한 번만 보내주기 때문에, 보낸 뒤 60초 동안은 버튼을 잠근다.
const RESEND_COOLDOWN_MS = 60 * 1000;

export function ResendConfirmationButton({ email }: { email: string }) {
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleResend() {
    setStatus("sending");
    setError(null);
    try {
      await resendSignupConfirmation(createClient(), email);
      setStatus("sent");
      setTimeout(() => setStatus("idle"), RESEND_COOLDOWN_MS);
    } catch (err) {
      setError(err instanceof Error ? err.message : "메일을 보내지 못했어요.");
      setStatus("idle");
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={handleResend}
        disabled={status !== "idle" || !email}
        className="self-start text-sm font-semibold text-sky-600 underline underline-offset-2 disabled:text-slate-400 disabled:no-underline dark:text-sky-400 dark:disabled:text-slate-500"
      >
        {status === "sending" ? "보내는 중..." : status === "sent" ? "인증 메일을 다시 보냈어요" : "인증 메일 다시 보내기"}
      </button>
      {status === "sent" && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          메일이 안 보이면 스팸함도 확인해주세요. 링크는 이 브라우저에서 열어주세요.
        </p>
      )}
      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}
