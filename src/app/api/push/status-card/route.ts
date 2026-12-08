import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendStatusCardNow } from "@/lib/notifications/sendStatusCards";

export const runtime = "nodejs";

// 설정의 "알림창에 오늘 일정 띄우기"(안드로이드) 토글 — 이 기기의 푸시 구독(endpoint)에만 켜고 끈다.
// 켜면 5분 크론을 기다리지 않고 바로 한 번 보낸다. 끄면 알림창의 알림은 브라우저 쪽에서 바로 닫는다.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { endpoint?: unknown; enabled?: unknown } | null;
  if (typeof body?.endpoint !== "string" || typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 400 });
  }

  // 본인 구독만 바뀐다(push_subscriptions RLS). 내용 기록을 지워서 다음 크론에서도 새로 계산하게 한다.
  const { data: subscription, error } = await supabase
    .from("push_subscriptions")
    .update({ status_card_enabled: body.enabled, status_card_last: null })
    .eq("endpoint", body.endpoint)
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!subscription) {
    return NextResponse.json({ error: "이 기기의 알림 설정을 찾지 못했어요. '이 기기에서 알림 받기'를 껐다 다시 켜주세요." }, { status: 404 });
  }

  if (body.enabled) {
    try {
      await sendStatusCardNow(createAdminClient(), subscription.id);
    } catch {
      // 바로 보내기에 실패해도 켜진 상태는 저장됐으니, 5분 안에 크론이 다시 보낸다.
    }
  }
  return NextResponse.json({ ok: true });
}

