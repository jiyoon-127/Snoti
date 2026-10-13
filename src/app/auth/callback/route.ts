import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

// 구글 로그인(OAuth)을 하면 구글이 이 주소로 돌려보낸다 — URL에 담겨온 code를 실제 로그인
// 세션으로 바꿔서 쿠키에 저장한 다음, 홈으로 보낸다. proxy.ts는 이 경로만 로그인 전 상태에서도
// 통과시켜준다(안 그러면 세션이 생기기도 전에 /login으로 튕겨서 code를 교환할 기회가 없다).
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}/home`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=google`);
}
