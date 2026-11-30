import { readSchedulePages } from "@/lib/supabase/readSchedulePages";
import { refreshGoogle } from "@/lib/google-calendar/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { isImportedAllDayEvent, placeStudyBlocks, type PlacedBlock } from "@/lib/scheduling/placeStudyBlocks";
import { markBlocksRebalanced, markBlocksReplaced, saveRebalancedBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadProfile, dailyMaxMinutesOf } from "@/lib/supabase/profile";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

// 재배치 대상은 이미 확정된 개별 학습 블록이라 과목 평가 비율이 없으므로, quickTasks.ts와 같은 중간값을 쓴다.
const DEFAULT_GRADE_WEIGHT = 50;
const DUE_DAYS_AHEAD = 3;

function fallbackDueDate(): string {
  const date = new Date(`${todayDateOnly()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + DUE_DAYS_AHEAD);
  return date.toISOString().slice(0, 10);
}

export type RebalancePlacement = { placed: PlacedBlock[]; unplaced: boolean };

// 미완료/충돌로 다시 배치해야 하는 블록 하나를 위해 "빈 시간 어디에 들어갈지"만 미리 계산한다 (DB에 쓰지 않음).
// 재배치 대상 블록 자기 자신은 "이미 확정된 시간"에서 빼야 자기 자신과 겹친다고 오판하지 않는다.
export async function previewRebalance(
  supabase: TypedClient,
  input: { blockId: string; remainingMinutes: number }
): Promise<RebalancePlacement> {
  await refreshGoogle();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: original, error: originalError } = await supabase
    .from("schedule_blocks")
    .select("title")
    .eq("id", input.blockId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (originalError) {
    throw new Error(originalError.message);
  }
  if (!original) {
    throw new Error("원래 일정을 찾을 수 없어요.");
  }

  const [semester, profile] = await Promise.all([loadSemester(supabase), loadProfile(supabase)]);
  if (!semester) {
    throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");
  }

  const { data: existingBlocks, error: blocksError } = await readSchedulePages((from,to)=>supabase
    .from("schedule_blocks")
    .select("starts_at, ends_at, calendar_import_id")
    .eq("user_id", user.id)
    .neq("id", input.blockId).order("id").range(from,to));

  if (blocksError) {
    throw new Error(blocksError.message);
  }

  const remainingMinutes = Math.max(Math.round(input.remainingMinutes), 1);

  const result = placeStudyBlocks({
    semester,
    fixedBlocks: (existingBlocks ?? []).filter((block) => !isImportedAllDayEvent(block)).map((block) => ({
      startsAt: block.starts_at,
      endsAt: block.ends_at,
    })),
    tasks: [
      {
        id: "rebalance-preview",
        courseId: "",
        title: original.title,
        dueDate: fallbackDueDate(),
        gradeWeight: DEFAULT_GRADE_WEIGHT,
        estimatedMinutes: remainingMinutes,
      },
    ],
    dailyMaxMinutes: dailyMaxMinutesOf(profile),
    sleep: profile?.sleep,
  });

  return { placed: result.placed, unplaced: result.unplaced.length > 0 };
}

// "확인하고 재배치"/"이대로 확정" 시: 새 블록들을 저장한다.
// 원래 블록은 지우지 않고 그대로 둔다 (status='incomplete' 기록이 리포트에 남아있어야 하므로).
export async function confirmRebalance(
  supabase: TypedClient,
  input: { originalBlockId: string; placed: PlacedBlock[] }
): Promise<void> {
  if (input.placed.length === 0) return;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: original } = await supabase
    .from("schedule_blocks")
    .select("course_id, assignment_id, exam_kind")
    .eq("id", input.originalBlockId)
    .eq("user_id", user.id)
    .maybeSingle();

  // 과제 연결·시험 공부 표시도 이어받는다 — 안 그러면 다시 잡은 공부가 과제 상세의 "잡힌 공부"에 안 보인다.
  const inserts: ScheduleBlockInsert[] = input.placed.map((block) => ({
    user_id: user.id,
    course_id: original?.course_id ?? null,
    assignment_id: original?.assignment_id ?? null,
    exam_kind: original?.exam_kind ?? null,
    title: block.title,
    tone: "study",
    starts_at: block.startsAt,
    ends_at: block.endsAt,
    is_ai_placed: true,
    placement_reasons: block.reasons,
  }));

  await saveRebalancedBlocks(supabase, inserts);
  await markBlocksReplaced(supabase, [input.originalBlockId]);
}

// 캘린더 "일정이 겹쳐요" → 재배치 확정: 겹친 공부는 아직 안 한 공부라 기록으로 남길 필요가 없다.
// 예전엔 confirmRebalance처럼 새 블록만 추가해서 원래 공부가 겹친 자리에 그대로 남았다(같은 공부가
// 두 번 보이고 겹침 배너도 다시 뜸). 원래 행의 시간을 옮기고, 여러 번으로 나뉘면 나머지만 새로 만든다.
export async function confirmConflictRebalance(
  supabase: TypedClient,
  input: { originalBlockId: string; placed: PlacedBlock[] }
): Promise<void> {
  const [first, ...rest] = input.placed;
  if (!first) return;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: original, error } = await supabase
    .from("schedule_blocks")
    .update({ starts_at: first.startsAt, ends_at: first.endsAt, is_ai_placed: true, placement_reasons: first.reasons })
    .eq("id", input.originalBlockId)
    .eq("user_id", user.id)
    .select("course_id, assignment_id, exam_kind, title")
    .single();
  if (error) throw new Error(error.message);

  await markBlocksRebalanced(supabase, [input.originalBlockId]);
  if (rest.length > 0) {
    await saveRebalancedBlocks(
      supabase,
      rest.map((block) => ({
        user_id: user.id,
        course_id: original.course_id,
        assignment_id: original.assignment_id,
        exam_kind: original.exam_kind,
        title: original.title,
        tone: "study",
        starts_at: block.startsAt,
        ends_at: block.endsAt,
        is_ai_placed: true,
        placement_reasons: block.reasons,
      }))
    );
  }
}
