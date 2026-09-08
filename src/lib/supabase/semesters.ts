import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

export type SemesterInput = { startDate: string; endDate: string };

// 학기 시작일/종료일을 저장한다. "현재 학기"가 이미 있으면 그 학기 내용을 수정하는 것으로 보고
// 덮어쓰고, 없으면(첫 등록) 새로 만든다. 지난 학기 기록은 건드리지 않는다.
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

  const { data: current, error: findError } = await supabase
    .from("semesters")
    .select("id")
    .eq("user_id", user.id)
    .eq("is_current", true)
    .maybeSingle();

  if (findError) {
    throw new Error(findError.message);
  }

  if (current) {
    const { data, error } = await supabase
      .from("semesters")
      .update({ start_date: input.startDate, end_date: input.endDate })
      .eq("id", current.id)
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? "학기 정보를 저장하지 못했어요.");
    }

    return data;
  }

  const { data, error } = await supabase
    .from("semesters")
    .insert({ user_id: user.id, start_date: input.startDate, end_date: input.endDate })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "학기 정보를 저장하지 못했어요.");
  }

  return data;
}

// "다음 학기 시작하기"에서만 호출한다 — 지금 학기는 지난 학기로 넘기고(is_current=false),
// 새 학기를 현재 학기로 만든다. 과목/일정은 그대로 두고(시작·종료일로 자연히 구분됨), 새로 등록하면 된다.
export async function startNewSemester(
  supabase: TypedClient,
  input: SemesterInput
): Promise<{ id: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error: closeError } = await supabase
    .from("semesters")
    .update({ is_current: false })
    .eq("user_id", user.id)
    .eq("is_current", true);

  if (closeError) {
    throw new Error(closeError.message);
  }

  const { data, error } = await supabase
    .from("semesters")
    .insert({ user_id: user.id, start_date: input.startDate, end_date: input.endDate, is_current: true })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "새 학기를 시작하지 못했어요.");
  }

  return data;
}

// 저장된 "현재 학기" 시작일/종료일을 불러온다 (아직 등록 안 했으면 null).
export async function loadSemester(supabase: TypedClient): Promise<SemesterInput | null> {
  const { data, error } = await supabase
    .from("semesters")
    .select("start_date, end_date")
    .eq("is_current", true)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? { startDate: data.start_date, endDate: data.end_date } : null;
}

// 리포트의 "지난 학기 대비" 비교용 — 가장 최근에 끝난(is_current=false) 학기. 없으면 null(비교 불가).
export async function loadPreviousSemester(supabase: TypedClient): Promise<SemesterInput | null> {
  const { data, error } = await supabase
    .from("semesters")
    .select("start_date, end_date")
    .eq("is_current", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? { startDate: data.start_date, endDate: data.end_date } : null;
}
