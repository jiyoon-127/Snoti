import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// 구글 캘린더 구독 주소의 비밀 토큰(0051 마이그레이션). 주소 형태: /api/calendar/feed/<토큰>.ics
export const CALENDAR_FEED_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,}$/;

// 추측할 수 없게 24바이트(192비트) 난수를 URL에 그대로 쓸 수 있는 글자(base64url, 32자)로 만든다.
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function calendarFeedUrl(origin: string, token: string): string {
  return `${origin}/api/calendar/feed/${token}.ics`;
}

export async function loadCalendarFeedToken(supabase: TypedClient): Promise<string | null> {
  const { data, error } = await supabase.from("calendar_feed_tokens").select("token").maybeSingle();
  if (error) throw new Error(error.message);
  return data?.token ?? null;
}

// 처음 만들 때와 "주소 새로 만들기" 모두 이 함수 — 내 행을 새 토큰으로 덮어써서 예전 주소는 바로 끊긴다.
export async function issueCalendarFeedToken(supabase: TypedClient): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");

  const token = randomToken();
  const { error } = await supabase
    .from("calendar_feed_tokens")
    .upsert({ user_id: user.id, token, created_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return token;
}
