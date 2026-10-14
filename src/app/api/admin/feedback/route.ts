import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// 팀 전용 피드백 백오피스 — feedback 테이블은 select RLS 정책이 아예 없어서(의도적으로,
// 0010_feedback.sql 참고) 일반 로그인 사용자는 자기 글도 못 읽는다. 여기서만 서비스 롤 키로
// 우회해서 읽어오고, ADMIN_FEEDBACK_PASSWORD 하나로 팀만 들어올 수 있게 막는다 — 정식
// 권한 시스템(역할 구분)을 만들기엔 지금 규모에서 과하다고 판단해 가장 가벼운 방식을 썼다.
export async function POST(request: Request) {
  const adminPassword = process.env.ADMIN_FEEDBACK_PASSWORD;
  if (!adminPassword) {
    return NextResponse.json(
      { error: "ADMIN_FEEDBACK_PASSWORD가 설정되지 않았어요. 환경변수를 추가해주세요." },
      { status: 500 }
    );
  }

  const body = await request.json().catch(() => null);
  if (body?.password !== adminPassword) {
    return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("feedback")
    .select("id, user_id, message, page_path, created_at, is_checked")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // feedback.user_id와 profiles.id는 둘 다 auth.users(id)를 참조하는 형제 관계라, PostgREST
  // 임베드(feedback → profiles)로 바로 조인되지 않는다 — 과제 중복 감지 때 겪은 자기참조 FK
  // 임베드 문제와 같은 종류라, 여기서도 따로 한 번 더 조회해서 client에서 직접 매핑한다.
  const userIds = [...new Set((data ?? []).map((row) => row.user_id))];
  const nameById = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await admin.from("profiles").select("id, display_name").in("id", userIds);
    for (const profile of profiles ?? []) {
      nameById.set(profile.id, profile.display_name);
    }
  }

  const items = (data ?? []).map((row) => ({
    id: row.id,
    message: row.message,
    pagePath: row.page_path,
    createdAt: row.created_at,
    authorName: nameById.get(row.user_id) ?? "알 수 없음",
    isChecked: row.is_checked,
  }));

  return NextResponse.json({ items });
}

// 피드백 하나를 "확인함"으로 표시/해제한다 — 매번 전체 목록을 다시 훑지 않고 안 본 것만
// 구분할 수 있게 한다. GET과 같은 비밀번호 방식으로 보호한다(별도 세션/권한 체계 없음).
export async function PATCH(request: Request) {
  const adminPassword = process.env.ADMIN_FEEDBACK_PASSWORD;
  if (!adminPassword) {
    return NextResponse.json(
      { error: "ADMIN_FEEDBACK_PASSWORD가 설정되지 않았어요. 환경변수를 추가해주세요." },
      { status: 500 }
    );
  }

  const body = await request.json().catch(() => null);
  if (body?.password !== adminPassword) {
    return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  }
  if (typeof body?.id !== "string" || typeof body?.isChecked !== "boolean") {
    return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("feedback")
    .update({ is_checked: body.isChecked })
    .eq("id", body.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
