import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// 모든 요청 전에 실행된다 (구 middleware.ts — Next.js 16부터 proxy.ts로 이름이 바뀜).
// 1) 세션 토큰이 만료 직전이면 여기서 갱신해서 쿠키에 다시 써준다.
// 2) 세션이 아예 없으면(첫 방문) 로그인 화면 없이 Supabase Anonymous Auth로 자동 로그인시킨다.
export async function proxy(request: NextRequest) {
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

  // /login에서는 자동 익명 로그인을 건너뛴다 — 안 그러면 로그인 폼을 보여주기도 전에
  // 새 익명 계정이 먼저 만들어져서, 사용자가 로그인하려는 기존 계정과 뒤섞이게 된다.
  const isLoginPage = request.nextUrl.pathname === "/login";

  if (!user && !isLoginPage) {
    await supabase.auth.signInAnonymously();
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.png$).*)",
  ],
};
