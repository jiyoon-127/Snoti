"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { AppMark } from "@/components/ui/AppMark";
import { FriendAvatar } from "@/components/features/friends/FriendAvatar";
import { ResendConfirmationButton } from "@/components/features/auth/ResendConfirmationButton";
import { ConsentCheckbox } from "@/components/features/auth/ConsentCheckbox";
import { newConsentRecord } from "@/lib/consent";
import { AVATAR_COLORS, DEFAULT_AVATAR_COLOR } from "@/lib/supabase/friends";
import { authCallbackUrl, rememberAuthFlow } from "@/lib/supabase/authEmails";
import { createClient } from "@/lib/supabase/client";

// `/signup` — 이메일로 새 계정을 만든다. 이름은 options.data(user_metadata)로 같이 넘겨서,
// handle_new_user 트리거(0028, 0035)가 profiles 행을 만드는 바로 그 시점에 display_name과
// avatar_color를 채우게 한다 — "이메일 확인"이 켜져 있으면 가입 직후엔 세션이 없어서
// 클라이언트에서 따로 updateDisplayName/updateAvatarColor를 호출할 수 없는데, 트리거 쪽에서
// 처리하면 이 경우에도 비지 않는다.
const HOME_ROUTE = "/home";
const LOGIN_ROUTE = "/login";
const MIN_PASSWORD_LENGTH = 6;

export default function SignupPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const router = useRouter();
  // 로그인 실패 → "회원가입할까요?"에서 넘어온 경우, 로그인 화면에 입력했던 이메일을 그대로 채워준다.
  const { email: prefilledEmail } = use(searchParams);
  const [name, setName] = useState("");
  const [avatarColor, setAvatarColor] = useState(DEFAULT_AVATAR_COLOR);
  const [email, setEmail] = useState(prefilledEmail ?? "");
  const [password, setPassword] = useState("");
  const [hasConsented, setHasConsented] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상으로 입력해주세요.`);
      return;
    }
    if (!hasConsented) {
      setError("개인정보 수집·이용에 동의해야 가입할 수 있어요.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = createClient();
      rememberAuthFlow("signup");
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        // 확인 메일 링크를 누르면 /auth/callback을 거쳐 바로 로그인된 채로 홈에 들어오게 한다.
        // 동의 기록(privacy_consent)도 계정 정보에 같이 남긴다 — proxy.ts가 이걸 보고 동의 화면을 건너뛴다.
        options: {
          data: {
            display_name: name.trim() || undefined,
            avatar_color: avatarColor,
            privacy_consent: newConsentRecord(),
          },
          emailRedirectTo: authCallbackUrl("signup"),
        },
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
      setNotice("확인 이메일을 보냈어요. 메일함에서 링크를 눌러 가입을 완료해주세요. (링크는 이 브라우저에서 열어주세요)");
      setIsSubmitting(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "회원가입하지 못했어요.");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4">
      <AppMark />
      <h1 className="mt-4 text-2xl font-bold text-slate-900 dark:text-slate-50">회원가입</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">이메일로 새 계정을 만들어요</p>

      <div className="mt-6 flex flex-col items-center gap-3">
        <FriendAvatar colorClass={avatarColor} size="h-16 w-16" />
        <div className="flex gap-2">
          {AVATAR_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`프로필 색 ${color}`}
              onClick={() => setAvatarColor(color)}
              className={`h-8 w-8 rounded-full ${color} ${
                avatarColor === color
                  ? "ring-2 ring-offset-2 ring-slate-900 dark:ring-offset-slate-950 dark:ring-slate-50"
                  : ""
              }`}
            />
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 flex w-full flex-col gap-3">
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="이름 (선택)"
          autoComplete="name"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />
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
          placeholder={`비밀번호 (${MIN_PASSWORD_LENGTH}자 이상)`}
          autoComplete="new-password"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-3 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-sky-400"
        />

        <ConsentCheckbox checked={hasConsented} onChange={setHasConsented} />

        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        {notice && <p className="text-sm text-emerald-600 dark:text-emerald-400">{notice}</p>}
        {notice && <ResendConfirmationButton email={email.trim()} />}

        <button
          type="submit"
          disabled={isSubmitting || !hasConsented}
          className="mt-1 w-full rounded-xl bg-sky-500 py-4 text-base font-bold text-white disabled:opacity-60"
        >
          {isSubmitting ? "가입 중..." : "회원가입"}
        </button>
      </form>

      <button
        type="button"
        onClick={() => router.push(LOGIN_ROUTE)}
        className="mt-4 text-sm font-semibold text-sky-600 dark:text-sky-400"
      >
        이미 계정이 있으신가요? 로그인
      </button>
    </div>
  );
}
