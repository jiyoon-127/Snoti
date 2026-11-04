import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { markBlocksRebalanced, saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { maybeCreateAssignmentForQuickTask, type QuickTaskDraft } from "@/lib/supabase/quickTasks";
import { addMinutesToIso } from "@/lib/scheduling/format";
import { logPilotEvent } from "@/lib/supabase/pilotEvents";

type TypedClient = SupabaseClient<Database>;
type QuickTaskInsert = Database["public"]["Tables"]["quick_tasks"]["Insert"];

// "자동 배치" 대신 사용자가 주간 시간표에서 직접 고른 시간에 일정 추가를 확정한다.
// quick_tasks에 기록을 남기는 것까지는 confirmQuickTask와 같고, placeStudyBlocks(AI 배치)를 거치지 않고
// 고른 시작 시각 그대로 schedule_blocks 하나를 만든다는 점만 다르다.
export async function confirmQuickTaskManual(
  supabase: TypedClient,
  draft: QuickTaskDraft,
  startsAt: string
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const insertPayload: QuickTaskInsert = {
    user_id: user.id,
    course_id: draft.courseId,
    category: draft.category,
    title: draft.title,
    due_at: draft.dueAt,
    estimated_minutes: draft.estimatedMinutes,
    prefers_split: draft.prefersSplit,
    source: draft.source,
    raw_input: draft.rawInput,
  };

  const { error: insertError } = await supabase.from("quick_tasks").insert(insertPayload);
  if (insertError) {
    throw new Error(insertError.message);
  }

  const assignmentId = await maybeCreateAssignmentForQuickTask(supabase, draft);

  const endsAt = addMinutesToIso(startsAt, draft.estimatedMinutes ?? 60);
  await saveScheduleBlocks(supabase, [
    {
      user_id: user.id,
      course_id: draft.courseId,
      assignment_id: assignmentId,
      title: draft.title,
      tone: "study",
      starts_at: startsAt,
      ends_at: endsAt,
      is_ai_placed: false,
    },
  ]);
}

// 캘린더 "일정이 겹쳐요" 재배치 화면에서 "빈 시간 자동 찾기" 대신 사용자가 직접 고른 시간으로 확정한다.
// 겹친 공부는 아직 안 한 공부라, 새로 하나 더 만들지 않고 원래 행의 시간만 옮긴다 — 예전엔 새 블록을
// 추가해서 같은 공부가 두 번 보이고 겹친 자리에도 그대로 남았다. 직접 고른 시간이라 AI 배치 표시는 지운다.
export async function confirmRebalanceManual(
  supabase: TypedClient,
  input: { originalBlockId: string; startsAt: string; endsAt: string }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase
    .from("schedule_blocks")
    .update({ starts_at: input.startsAt, ends_at: input.endsAt, is_ai_placed: false, placement_reasons: null })
    .eq("id", input.originalBlockId)
    .eq("user_id", user.id);
  if (error) throw new Error(error.message);
  await markBlocksRebalanced(supabase, [input.originalBlockId]);
}

// 일정 상세 화면의 "나눠서 하기" — 통째로 하나였던 공부 시간을 사용자가 고른 여러 시간으로 쪼갠다.
// 새 세션들을 먼저 만들고, 성공하면 그제서야 원래 블록을 지운다(순서를 바꾸면 중간에 실패했을 때
// 일정이 통째로 사라질 수 있다 — regenerateClassBlocksForCourse에서 겪었던 것과 같은 이유).
export async function splitScheduleBlock(
  supabase: TypedClient,
  input: { originalBlockId: string; sessions: { startsAt: string; endsAt: string }[] }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: original, error: originalError } = await supabase
    .from("schedule_blocks")
    .select("*")
    .eq("id", input.originalBlockId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (originalError) {
    throw new Error(originalError.message);
  }
  if (!original) {
    throw new Error("원래 일정을 찾을 수 없어요.");
  }

  const multi = input.sessions.length > 1;
  await saveScheduleBlocks(
    supabase,
    input.sessions.map((session, index) => ({
      user_id: user.id,
      course_id: original.course_id,
      ...(original.exam_kind ? { exam_kind: original.exam_kind } : {}),
      // 나뉜 세션들도 같은 과제의 공부 시간이므로, 연결된 과제가 있었으면 전부 그대로 물려받는다
      // (안 그러면 캘린더에서 나눈 세션을 탭했을 때 "연결된 과제" 편집 칸이 사라져 버린다).
      assignment_id: original.assignment_id,
      title: multi ? `${original.title} · ${index + 1}차` : original.title,
      tone: "study",
      starts_at: session.startsAt,
      ends_at: session.endsAt,
      is_ai_placed: false,
    }))
  );

  const { error: deleteError } = await supabase
    .from("schedule_blocks")
    .delete()
    .eq("id", input.originalBlockId)
    .eq("user_id", user.id);
  if (deleteError) {
    throw new Error(deleteError.message);
  }
  // AI가 배치한 공부를 직접 나눴으면 "추천을 고친 것"으로 기록한다(파일럿 AI 추천 수용률).
  if (original.is_ai_placed && original.tone === "study") {
    await logPilotEvent(supabase, "ai_block_split", {
      blockId: original.id,
      detail: { createdAt: original.created_at, sessions: input.sessions.length },
    });
  }
}
