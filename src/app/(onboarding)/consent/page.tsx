"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppMark } from "@/components/ui/AppMark";
import { ConsentCheckbox } from "@/components/features/auth/ConsentCheckbox";
import { createClient } from "@/lib/supabase/client";
import { newConsentRecord } from "@/lib/consent";

// `/consent` — 개인정보 수집·이용 동의 화면. 회원가입 화면에서 이미 동의한 사람은 안 온다.
// 구글 로그인(회원가입 화면을 안 거침)으로 처음 들어온 사람, 동의서가 생기기 전에 가입한 사람,
// 동의서 버전이 바뀐 사람을 proxy.ts가 여기로 보낸다. 동의하지 않으면 로그아웃시킨다.
const HOME_ROUTE = "/home";
const LOGIN_ROUTE = "/login";

export default function ConsentPage() {
  const router = useRouter();
  const [hasConsented, setHasConsented] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAgree() {
    setIsSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        data: { privacy_consent: newConsentRecord() },
      });
      if (updateError) throw new Error(updateError.message);
      // 세션 쿠키에 새 동의 기록이 반영된 뒤 proxy를 다시 거치도록 새로 불러온다.
      router.replace(HOME_ROUTE);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장하지 못했어요. 다시 시도해주세요.");
      setIsSubmitting(false);
    }
  }

  async function handleDecline() {
    setIsSubmitting(true);
    await createClient().auth.signOut().catch(() => {});
    router.replace(LOGIN_ROUTE);
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
      <AppMark />
      <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-slate-50">시작하기 전에</h1>
      <p className="mt-1 text-center text-sm text-slate-500 dark:text-slate-400">
        Snoti를 쓰려면 개인정보 수집·이용 동의가 필요해요
      </p>

      <div className="mt-6 w-full">
        <ConsentCheckbox checked={hasConsented} onChange={setHasConsented} defaultOpen />
      </div>

      {error && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      <button
        type="button"
        onClick={handleAgree}
        disabled={!hasConsented || isSubmitting}
        className="mt-4 w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
      >
        {isSubmitting ? "저장 중..." : "동의하고 시작하기"}
      </button>
      <button
        type="button"
        onClick={handleDecline}
        disabled={isSubmitting}
        className="mt-3 text-sm font-semibold text-slate-500 dark:text-slate-400"
      >
        동의하지 않고 로그아웃
      </button>
    </div>
  );
}
