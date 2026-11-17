import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// 파일럿 측정용 사용자 선택 기록(마이그레이션 0043 pilot_events, 검증 계획 6절).
// - AI가 배치한 공부를 사용자가 직접 옮기기/나누기/지우기 → "AI 추천 수용률"
// - 재조정 제안에서 무엇을 골랐는지 → "재조정 수락률"
// 부가 기록이라 실패해도(마이그레이션 전 포함) 사용자 화면에는 영향을 주지 않는다.
export type PilotEventKind = "ai_block_moved" | "ai_block_split" | "ai_block_deleted" | "rebalance_choice";

// deadline_squeeze: 마감이 임박한 일을 넣으려고 마감이 더 늦은 공부를 미루자는 제안(빠른 입력 결과 화면)
export type RebalanceTrigger =
  | "missed"
  | "appointment"
  | "deadline_change"
  | "conflict"
  | "incomplete"
  | "deadline_squeeze"
  // restore_conflict: 휴강(하루 삭제)을 되돌리는데 그 시간에 공부가 있어 옮기자는 제안(캘린더)
  | "restore_conflict";
// 받아들임: rebalanced(제안대로) · manual(직접 시간 골라 옮김) · moved_study · moved
// 거절: dismissed · appointment_only · kept · skipped
// completed: 못 한 공부가 사실은 앱 없이 한 것이었음 (재조정 판단에서 뺀다)
export type RebalanceChoice =
  | "rebalanced"
  | "manual"
  | "moved_study"
  | "moved"
  | "dismissed"
  | "appointment_only"
  | "kept"
  | "skipped"
  | "completed";

export async function logPilotEvent(
  supabase: TypedClient,
  kind: PilotEventKind,
  options: { blockId?: string | null; detail?: Record<string, Json> } = {}
): Promise<void> {
  try {
    await supabase
      .from("pilot_events")
      .insert({ kind, block_id: options.blockId ?? null, detail: options.detail ?? {} });
  } catch {
    // 측정 기록 실패는 무시한다.
  }
}

export function logRebalanceChoice(
  supabase: TypedClient,
  trigger: RebalanceTrigger,
  choice: RebalanceChoice,
  count = 1
): Promise<void> {
  return logPilotEvent(supabase, "rebalance_choice", { detail: { trigger, choice, count } });
}
