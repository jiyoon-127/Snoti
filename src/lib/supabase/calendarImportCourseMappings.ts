import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// 가져온 일정에 과목을 지정할 때, 그 일정이 KLMS 같은 곳에서 준 분류 코드(external_category)를
// 갖고 있으면 "이 코드 = 이 과목"으로 기억해둔다. 다음 동기화부터는 같은 코드의 일정이 자동으로
// 이 과목으로 분류된다 — 매번 하나하나 지정할 필요가 없어진다.
export async function learnCalendarImportCourseMapping(
  supabase: TypedClient,
  params: { externalCategory: string; courseId: string }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error: upsertError } = await supabase.from("calendar_import_course_mappings").upsert(
    { user_id: user.id, external_category: params.externalCategory, course_id: params.courseId },
    { onConflict: "user_id,external_category" }
  );
  if (upsertError) {
    throw new Error(upsertError.message);
  }

  // 이미 가져와져 있지만 아직 과목이 안 붙어있던(= 지금 처음 지정하기 전까지 비어있던) 같은 코드의
  // 다른 일정들도 한 번에 맞춰준다 — 다음 동기화 때까지 기다리지 않아도 되게.
  const { error: backfillError } = await supabase
    .from("schedule_blocks")
    .update({ course_id: params.courseId })
    .eq("user_id", user.id)
    .eq("external_category", params.externalCategory)
    .is("course_id", null);
  if (backfillError) {
    throw new Error(backfillError.message);
  }
}
