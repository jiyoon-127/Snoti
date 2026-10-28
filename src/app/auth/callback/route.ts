import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { AUTH_FLOW_COOKIE } from "@/lib/supabase/authEmails";

export const runtime = "nodejs";

// 로그인 링크가 돌아오는 곳 — URL에 담겨온 code를 실제 로그인 세션으로 바꿔서 쿠키에 저장한다.
// proxy.ts는 이 경로만 로그인 전 상태에서도 통과시켜준다(안 그러면 세션이 생기기도 전에
// /login으로 튕겨서 code를 교환할 기회가 없다).
// 세 가지 경우가 여기로 온다 — type으로 구분해서 성공·실패 시 보낼 곳을 다르게 한다:
// - (type 없음) 구글 로그인
// - type=signup   가입 확인 메일의 링크 (src/lib/supabase/authEmails.ts)
// - type=recovery 비밀번호 재설정 메일의 링크 → 새 비밀번호 정하는 화면으로
const SUCCESS_ROUTES = { google: "/home", signup: "/home", recovery: "/reset-password" } as const;
// 메일 링크는 메일을 요청한 그 브라우저에서 열어야 code 교환이 된다(다른 브라우저·메일 앱 안
// 브라우저에서 열면 실패). 가입 확인은 링크를 누른 시점에 이미 인증이 끝나 있어서, 실패해도
// "로그인해 주세요"로 안내하면 된다.
const FAILURE_ROUTES = {
  google: "/login?error=google",
  signup: "/login?error=confirm",
  recovery: "/forgot-password?error=expired",
} as const;

type CallbackType = keyof typeof SUCCESS_ROUTES;

function isCallbackType(value: string | null | undefined): value is CallbackType {
  return value === "google" || value === "signup" || value === "recovery";
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // 보통은 ?type이 붙어 오지만, Supabase의 Redirect URLs 설정이 이 주소를 허용하지 않으면 메일
  // 링크가 type 없이 Site URL로 가고 proxy.ts가 여기로 넘겨준다 — 그때는 메일을 보낼 때 남겨둔
  // 쿠키(authEmails.ts)로 무슨 메일이었는지 알아낸다. 둘 다 없으면 구글 로그인으로 본다.
  const typeParam = searchParams.get("type");
  const cookieType = request.cookies.get(AUTH_FLOW_COOKIE)?.value;
  const type: CallbackType = isCallbackType(typeParam)
    ? typeParam
    : isCallbackType(cookieType)
      ? cookieType
      : "google";

  let destination: string = FAILURE_ROUTES[type];
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      destination = SUCCESS_ROUTES[type];
    }
  }

  const response = NextResponse.redirect(`${origin}${destination}`);
  // 한 번 쓴 표시는 지워서, 나중의 다른 로그인이 이 쿠키 때문에 엉뚱한 곳으로 가지 않게 한다.
  if (cookieType) response.cookies.delete(AUTH_FLOW_COOKIE);
  return response;
}
