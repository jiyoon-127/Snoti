import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// 과목 코드가 없는 캘린더(Google 캘린더 등)에서 가져온 일정 중, 제목에 등록된 과목 이름이 그대로
// 안 들어있어서(줄임말 등) 자동으로 과목을 못 찾은 것들에 "이 줄임말 = 이 과목"으로 과목을 지정할
// 때 쓴다. 한 번 지정해두면 같은 줄임말이 들어간 다음 일정부터는 자동으로 분류된다 — 과목 코드
// 매핑(calendarImportCourseMappings.ts)과 같은 원리.
export async function learnCalendarImportTitleAlias(
  supabase: TypedClient,
  params: { alias: string; courseId: string }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error: upsertError } = await supabase.from("calendar_import_title_aliases").upsert(
    { user_id: user.id, alias: params.alias, course_id: params.courseId },
    { onConflict: "user_id,alias" }
  );
  if (upsertError) {
    throw new Error(upsertError.message);
  }

  // 이미 가져와져 있지만 아직 과목이 안 붙어있던 다른 일정 중, 제목에 같은 줄임말이 들어있는 것도
  // 한 번에 맞춰준다 — 다음 동기화 때까지 기다리지 않아도 되게.
  const { error: backfillError } = await supabase
    .from("schedule_blocks")
    .update({ course_id: params.courseId })
    .eq("user_id", user.id)
    .ilike("external_title", `%${params.alias}%`)
    .is("course_id", null);
  if (backfillError) {
    throw new Error(backfillError.message);
  }
}
