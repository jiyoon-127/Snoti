import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

// 서비스 역할 키(RLS 우회) 클라이언트 — 오직 서버 전용 라우트(웹훅, cron)에서만 쓴다.
// 브라우저로 절대 노출되면 안 되므로 NEXT_PUBLIC_ 접두어가 없는 서버 전용 env로만 읽는다.
// (요청 하나에 로그인 세션이 없는 Database Webhook/cron 호출은 일반 anon 클라이언트로는
// RLS 때문에 다른 사용자 데이터를 조회할 수 없어서, 이 클라이언트가 필요하다.)
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았어요. .env.local에 추가해주세요."
    );
  }

  return createSupabaseClient<Database>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
