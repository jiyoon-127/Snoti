import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hasCurrentConsent } from "@/lib/consent";

// 모든 요청 전에 실행된다 (구 middleware.ts — Next.js 16부터 proxy.ts로 이름이 바뀜).
// 1) 세션 토큰이 만료 직전이면 여기서 갱신해서 쿠키에 다시 써준다.
// 2) 세션이 아예 없으면(첫 방문) /login으로 보낸다 — 예전엔 여기서 Supabase Anonymous Auth로
//    자동 로그인시켜서 누구나 링크만 열면 바로 들어왔는데, 배포 링크를 외부에 공유하면서
//    "Vercel 로그인 말고 우리 앱 자체 이메일 로그인으로 막아달라"는 요청에 따라 바꿨다 —
//    이제 이메일 계정이 있어야만(로그인 또는 /signup에서 새로 만들어야만) 들어온다.
export async function proxy(request: NextRequest) {
  // Supabase의 Redirect URLs 설정에 /auth/callback이 허용돼 있지 않으면, 메일 링크(비밀번호 재설정·
  // 가입 확인)가 Site URL인 `/?code=...`로 떨어진다 — 그러면 스플래시→튜토리얼로 넘어가 버려서
  // 링크가 아무 일도 안 한 것처럼 보였다. code를 들고 온 첫 화면 요청은 콜백으로 넘겨서 처리한다.
  if (request.nextUrl.pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const callbackUrl = request.nextUrl.clone();
    callbackUrl.pathname = "/auth/callback";
    return NextResponse.redirect(callbackUrl);
  }

  let response = NextResponse.next({ request });

  // Supabase 환경변수가 아직 설정되지 않은 동안(.env.local 준비 전)에는
  // 이 앱 전체가 막히지 않도록 그냥 통과시킨다.
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 로그인 전에도 보여야 하는 화면들 — /login 자체는 당연하고, 스플래시(`/`)·기능 소개
  // 워크스루(`/walkthrough`)도 "처음 온 사람이 튜토리얼을 보고 나서 로그인 화면으로" 흐름이
  // 되려면 로그인 전 상태에서도 열려 있어야 한다(안 그러면 튜토리얼이 뜨기도 전에 /login으로
  // 튕겨서 아무도 못 본다).
  // /forgot-password는 비밀번호를 잊어서 로그인을 못 하는 사람이 쓰는 화면이라 당연히 열려 있어야
  // 한다. 반대로 /reset-password는 메일 링크로 들어와 세션이 생긴 뒤에만 쓰는 화면이라 여기 안 넣는다.
  const PUBLIC_PATHS = ["/login", "/signup", "/forgot-password", "/", "/walkthrough"];
  // Vercel Cron이 호출하는 경로들 — 크론은 로그인 세션 없이 서버-서버로 직접 호출하는데, 여기서
  // 걸러지면 /login HTML로 리다이렉트되어 라우트 본문이 아예 실행되지 못한다(그 안의
  // CRON_SECRET 검사까지 가지도 못함). 이 경로들은 각자 CRON_SECRET으로 스스로를 보호하므로
  // 세션 검사에서 제외한다.
  // Supabase Database Webhook(알림 → 휴대폰 푸시)도 같은 이유로 세션 없이 들어온다 — 여기서 막히면
  // /login HTML을 받고 200으로 끝나서 푸시가 조용히 안 갔다. 이 라우트는 x-webhook-secret으로 스스로를 보호한다.
  const CRON_PATHS = [
    "/api/calendar/auto-sync",
    "/api/reminders/daily-focus",
    "/api/reminders/daily-summary",
    "/api/reminders/focus-start",
    "/api/notifications/webhook",
  ];
  // 구글 로그인(OAuth) 콜백은 아직 세션이 생기기 전에 먼저 도착하는 요청이라, 이 경로만
  // 로그인 없이도 통과시켜줘야 그 안에서 code를 세션으로 교환할 수 있다.
  const isPublicPath =
    PUBLIC_PATHS.includes(request.nextUrl.pathname) ||
    request.nextUrl.pathname.startsWith("/auth/callback") ||
    CRON_PATHS.includes(request.nextUrl.pathname);

  if (!user && !isPublicPath) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // 로그인은 됐는데 개인정보 동의 기록이 없으면(구글 로그인으로 처음 왔거나, 동의서가 생기기 전에
  // 가입했거나, 동의서 버전이 바뀐 경우) 앱 화면에 들어가기 전에 /consent로 보낸다. 화면 이동만
  // 막는다 — /api 요청까지 돌리면 화면 속 데이터 요청이 HTML을 받아서 깨진다. 팀 백오피스(/admin)와
  // 로그인 처리 경로(/auth)도 제외한다.
  const pathname = request.nextUrl.pathname;
  const isConsentExempt =
    pathname === "/consent" ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/auth") ||
    isPublicPath;
  if (user && !isConsentExempt && !hasCurrentConsent(user.user_metadata)) {
    return NextResponse.redirect(new URL("/consent", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.png$).*)",
  ],
};
