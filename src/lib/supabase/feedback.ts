import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

export async function sendFeedback(
  supabase: TypedClient,
  message: string,
  pagePath?: string
): Promise<void> {
  const trimmed = message.trim();
  if (!trimmed) {
    throw new Error("내용을 입력해주세요.");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase.from("feedback").insert({
    user_id: user.id,
    message: trimmed,
    page_path: pagePath ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }
}
