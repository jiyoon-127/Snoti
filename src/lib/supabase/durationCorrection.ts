import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// 완료 기록 기반 보정 계수(명세서 #12, implementation.md 4.7절)는 데이터가 이 정도는 쌓여야 신뢰할 만하다고 보고 적용한다.
const MIN_SAMPLE_SIZE_FOR_CORRECTION = 5;
// 몇 번 크게 늦게(또는 일찍) 끝낸 기록 때문에 학습 시간이 2~3배로 튀지 않게 범위를 제한한다.
const MIN_CORRECTION_FACTOR = 0.7;
const MAX_CORRECTION_FACTOR = 1.5;

export function clampCorrectionFactor(factor: number): number {
  if (!Number.isFinite(factor)) return 1;
  return Math.min(MAX_CORRECTION_FACTOR, Math.max(MIN_CORRECTION_FACTOR, factor));
}

// "실제 소요시간 / 예상시간" 평균 — 1.2면 "이 사용자는 보통 예상보다 20% 더 걸린다". 표본이 부족하면 1(보정 없음).
export async function loadDurationCorrectionFactor(supabase: TypedClient, userId: string): Promise<number> {
  const { data } = await supabase
    .from("user_scheduling_stats")
    .select("duration_correction_factor, sample_size")
    .eq("user_id", userId)
    .maybeSingle();

  if (!data || data.sample_size < MIN_SAMPLE_SIZE_FOR_CORRECTION) return 1;
  return clampCorrectionFactor(Number(data.duration_correction_factor));
}
