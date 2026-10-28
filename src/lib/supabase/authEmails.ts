import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

type TypedClient = SupabaseClient<Database>;

// 인증 관련 메일(가입 확인 메일 다시 보내기, 비밀번호 재설정 메일) 보내기.
// 메일 속 링크를 누르면 Supabase가 /auth/callback?type=...으로 돌려보내고, 콜백이 type을 보고
// 성공·실패 시 어디로 보낼지 정한다 (src/app/auth/callback/route.ts).
export type AuthCallbackType = "signup" | "recovery";

// Supabase 대시보드의 Redirect URLs에 이 주소가 허용돼 있지 않으면, Supabase는 메일 링크를
// ?type 없이 Site URL(`/?code=...`)로 보내버린다 — proxy.ts가 그걸 /auth/callback으로 넘겨주는데,
// 그때도 "비밀번호 재설정 메일이었다"는 걸 알 수 있게 메일을 보낼 때 쿠키로 같이 남겨둔다.
export const AUTH_FLOW_COOKIE = "snoti-auth-flow";
const AUTH_FLOW_COOKIE_MAX_AGE_SECONDS = 60 * 60; // 재설정 링크 유효 시간(기본 1시간)과 맞춤

export function rememberAuthFlow(type: AuthCallbackType) {
  document.cookie = `${AUTH_FLOW_COOKIE}=${type}; path=/; max-age=${AUTH_FLOW_COOKIE_MAX_AGE_SECONDS}; samesite=lax`;
}

export function authCallbackUrl(type: AuthCallbackType): string {
  return `${window.location.origin}/auth/callback?type=${type}`;
}

// Supabase 기본 메일 발송은 같은 주소로 60초에 한 번만 보낼 수 있어서, 너무 빨리 다시 누르면
// 에러가 난다 — 영어 원문 대신 알아듣기 쉬운 문구로 바꿔준다.
function friendlyEmailError(error: { code?: string; message: string }): string {
  if (error.code === "over_email_send_rate_limit") {
    return "메일을 너무 자주 보냈어요. 1분쯤 뒤에 다시 시도해주세요.";
  }
  if (error.code === "email_address_invalid" || error.code === "validation_failed") {
    return "이메일 주소를 다시 확인해주세요.";
  }
  return error.message;
}

export async function resendSignupConfirmation(supabase: TypedClient, email: string): Promise<void> {
  rememberAuthFlow("signup");
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: authCallbackUrl("signup") },
  });
  if (error) {
    throw new Error(friendlyEmailError(error));
  }
}

// 보안상 Supabase는 없는 이메일이어도 성공으로 응답한다(가입 여부를 남이 알아낼 수 없게) —
// 그래서 화면 문구도 "가입된 이메일이면 메일이 가요"로 안내한다.
export async function sendPasswordResetEmail(supabase: TypedClient, email: string): Promise<void> {
  rememberAuthFlow("recovery");
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: authCallbackUrl("recovery"),
  });
  if (error) {
    throw new Error(friendlyEmailError(error));
  }
}
