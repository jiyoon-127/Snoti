import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

export type SemesterInput = { startDate: string; endDate: string };

// 학기 시작일/종료일을 저장한다. 사용자당 1개(unique user_id)라서 upsert로 처리 —
// 이미 있으면 덮어쓰고, 없으면 새로 만든다.
export async function saveSemester(
  supabase: TypedClient,
  input: SemesterInput
): Promise<{ id: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data, error } = await supabase
    .from("semesters")
    .upsert(
      { user_id: user.id, start_date: input.startDate, end_date: input.endDate },
      { onConflict: "user_id" }
    )
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "학기 정보를 저장하지 못했어요.");
  }

  return data;
}

// 저장된 학기 시작일/종료일을 불러온다 (아직 등록 안 했으면 null).
export async function loadSemester(supabase: TypedClient): Promise<SemesterInput | null> {
  const { data, error } = await supabase
    .from("semesters")
    .select("start_date, end_date")
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? { startDate: data.start_date, endDate: data.end_date } : null;
}
