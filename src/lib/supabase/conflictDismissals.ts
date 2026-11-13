import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

type ConflictPair = {
  studyBlock: { id: string; startsAt: string };
  otherBlock: { id: string; startsAt: string };
};

// 캘린더 "일정이 겹쳐요"에서 "취소"를 누른 겹침(0045 conflict_dismissals). 두 일정의 시작 시각까지
// 키에 넣어서, 둘 중 하나라도 시간이 바뀌면 새 겹침으로 보고 다시 묻는다. 시각은 DB가 돌려주는 글자
// 모양이 달라도 같게 비교되도록 숫자(ms)로 바꿔 넣는다.
export function conflictDismissalKey({ studyBlock, otherBlock }: ConflictPair): string {
  return [studyBlock.id, Date.parse(studyBlock.startsAt), otherBlock.id, Date.parse(otherBlock.startsAt)].join("|");
}

// 이 공부 일정들에 대해 이미 "취소"한 겹침을 불러온다. 마이그레이션 전이거나 실패해도 캘린더는
// 그대로 떠야 하니, 그때는 빈 목록으로 둔다(예전처럼 다시 물을 뿐이다).
export async function loadConflictDismissals(supabase: TypedClient, studyBlockIds: string[]): Promise<Set<string>> {
  if (studyBlockIds.length === 0) return new Set();
  const { data, error } = await supabase
    .from("conflict_dismissals")
    .select("study_block_id, other_block_id, study_starts_at, other_starts_at")
    .in("study_block_id", studyBlockIds);
  if (error) return new Set();
  return new Set(
    (data ?? []).map((row) =>
      conflictDismissalKey({
        studyBlock: { id: row.study_block_id, startsAt: row.study_starts_at },
        otherBlock: { id: row.other_block_id, startsAt: row.other_starts_at },
      })
    )
  );
}

export async function dismissConflict(supabase: TypedClient, { studyBlock, otherBlock }: ConflictPair): Promise<void> {
  const { error } = await supabase.from("conflict_dismissals").upsert(
    {
      study_block_id: studyBlock.id,
      other_block_id: otherBlock.id,
      study_starts_at: studyBlock.startsAt,
      other_starts_at: otherBlock.startsAt,
    },
    { onConflict: "user_id,study_block_id,other_block_id,study_starts_at,other_starts_at", ignoreDuplicates: true }
  );
  if (error) throw new Error(error.message);
}
