import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

export type Profile = { displayName: string; friendCode: string };

// 신규 사용자 생성 시 handle_new_user 트리거가 profiles 행을 자동으로 만들어주므로
// (0001_init.sql), 여기서는 이미 있는 행을 읽기만 하면 된다.
export async function loadProfile(supabase: TypedClient): Promise<Profile | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, friend_code")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? { displayName: data.display_name, friendCode: data.friend_code } : null;
}

export async function updateDisplayName(
  supabase: TypedClient,
  displayName: string
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName })
    .eq("id", user.id);

  if (error) {
    throw new Error(error.message);
  }
}
