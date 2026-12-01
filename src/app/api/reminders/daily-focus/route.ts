import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/serverSecrets";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEveningReminders } from "@/lib/notifications/sendEveningReminders";

export const runtime = "nodejs";

// 저녁 리마인더 — 예전엔 Vercel Cron이 밤 9시에 한 번 불렀는데, 이제 사람마다 잠들기 30분 전에 보내서
// 5분마다 도는 집중 시작 알림 크론(focus-start)이 sendEveningReminders를 함께 부른다.
// 이 라우트는 수동으로 한 번 돌려볼 때를 위해 남겨둔다(지금 보낼 차례인 사람에게만 보낸다).
// 사용자 세션이 없는 서버-서버 호출이라 service role 클라이언트가 필요하다.
export async function POST(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    return NextResponse.json(await sendEveningReminders(createAdminClient(), new Date().toISOString()));
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}

export const GET = POST;
