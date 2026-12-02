import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { disconnectGoogleCalendar } from "@/lib/googleCalendar/disconnect";

export const runtime = "nodejs";
export const maxDuration = 30;

// 설정의 "계정 삭제" — 로그인한 본인 계정만 지운다. 구글 캘린더 연결을 먼저 끊고(구글의 'Snoti' 캘린더 삭제·
// 권한 반환), 그다음 계정을 지운다. 과목·일정·기록 등 모든 데이터는 auth.users를 가리키는
// "on delete cascade"로 계정과 함께 지워진다.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });

  const admin = createAdminClient();
  await disconnectGoogleCalendar(admin, user.id);

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    return NextResponse.json({ error: "계정을 삭제하지 못했어요. 잠시 후 다시 시도해주세요." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
