import { readSchedulePages } from "@/lib/supabase/readSchedulePages";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { isImportedAllDayEvent, type PlacedBlock, type SleepSchedule } from "@/lib/scheduling/placeStudyBlocks";
import type { AppointmentRebalancePlan, RebalanceCandidateBlock } from "@/lib/scheduling/appointmentRebalance";
import { markBlocksRebalanced, markBlocksReplaced, saveRebalancedBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadProfile, dailyMaxMinutesOf } from "@/lib/supabase/profile";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

// 공부 일정 여러 개를 한꺼번에 옮기는 재배치들(약속 추가 전, 못 한 공부, 과제 마감 변경)이 같이 쓰는
// DB 쪽 도우미. 계산 자체는 src/lib/scheduling/appointmentRebalance.ts의 planStudyBlockMoves가 한다.

// 화면에 보여주고 저장할 때 필요한 정보까지 담은 공부 일정.
export type MovableStudyBlock = RebalanceCandidateBlock & {
  courseName?: string;
  assignmentId: string | null;
  examKind: "midterm" | "final" | null;
};

export type StudyBlockMove = { block: MovableStudyBlock; placed: PlacedBlock[] };

export type StudyBlockMovePreview = {
  moves: StudyBlockMove[];
  // 빈 시간이 부족해서 못 옮긴 것
  stuck: MovableStudyBlock[];
  // 연결된 과제 마감이 이미 지나서 옮길 수 없는 것
  expired: MovableStudyBlock[];
};

export type MoveContext = {
  userId: string;
  now: string;
  blocks: MovableStudyBlock[]; // 사용자의 모든 일정 (공부가 아닌 것 포함)
  semester: { startDate: string; endDate: string };
  sleep: SleepSchedule | undefined;
  dailyMaxMinutes: number;
};

export async function loadMoveContext(supabase: TypedClient): Promise<MoveContext> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const [{ data, error }, semester, profile] = await Promise.all([
    readSchedulePages((from,to)=>supabase
      .from("schedule_blocks")
      .select("id, title, tone, status, is_locked, starts_at, ends_at, course_id, assignment_id, exam_kind, calendar_import_id, courses(name)")
      .eq("user_id", user.id).order("id").range(from,to)),
    loadSemester(supabase),
    loadProfile(supabase),
  ]);
  if (error) throw new Error(error.message);
  if (!semester) throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");

  return {
    userId: user.id,
    now: new Date().toISOString(),
    semester,
    sleep: profile?.sleep,
    dailyMaxMinutes: dailyMaxMinutesOf(profile),
    // 외부 캘린더의 하루 종일 일정은 표시용일 수 있어 빈 시간 계산에서 뺀다(isImportedAllDayEvent).
    blocks: (data ?? []).filter((block) => !isImportedAllDayEvent(block)).map((block) => ({
      id: block.id,
      title: block.title,
      tone: block.tone,
      status: block.status,
      isLocked: block.is_locked,
      startsAt: block.starts_at,
      endsAt: block.ends_at,
      courseId: block.course_id,
      courseName: (block.courses as { name: string } | null)?.name,
      assignmentId: block.assignment_id,
      examKind: block.exam_kind,
      deadlineAt: null,
    })),
  };
}

// 과제에 연결된 공부는 그 과제 마감 전까지만 옮긴다 — 블록마다 마감 시각(KST)을 채워 넣는다.
export async function attachAssignmentDeadlines(
  supabase: TypedClient,
  blocks: MovableStudyBlock[]
): Promise<MovableStudyBlock[]> {
  const assignmentIds = [...new Set(blocks.flatMap((block) => (block.assignmentId ? [block.assignmentId] : [])))];
  if (assignmentIds.length === 0) return blocks;

  const { data } = await supabase.from("assignments").select("id, due_date, due_time").in("id", assignmentIds);
  const deadlineById = new Map(
    (data ?? []).flatMap((assignment) =>
      assignment.due_date
        ? [[assignment.id, `${assignment.due_date}T${(assignment.due_time ?? "23:59").slice(0, 5)}:00+09:00`] as const]
        : []
    )
  );
  return blocks.map((block) => ({
    ...block,
    deadlineAt: block.assignmentId ? deadlineById.get(block.assignmentId) ?? null : null,
  }));
}

export function toMovePreview(plan: AppointmentRebalancePlan, blocksToMove: MovableStudyBlock[]): StudyBlockMovePreview {
  const byId = new Map(blocksToMove.map((block) => [block.id, block]));
  return {
    moves: plan.moves.map((move) => ({ block: byId.get(move.blockId)!, placed: move.placed })),
    stuck: plan.stuckBlockIds.map((id) => byId.get(id)!),
    expired: plan.expiredBlockIds.map((id) => byId.get(id)!),
  };
}

function extraInsert(userId: string, block: MovableStudyBlock, placed: PlacedBlock): ScheduleBlockInsert {
  return {
    user_id: userId,
    course_id: block.courseId,
    assignment_id: block.assignmentId,
    exam_kind: block.examKind,
    title: block.title,
    tone: "study",
    starts_at: placed.startsAt,
    ends_at: placed.endsAt,
    is_ai_placed: true,
    placement_reasons: placed.reasons,
  };
}

async function requireUserId(supabase: TypedClient): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }
  return user.id;
}

// 아직 안 한 공부를 옮길 때: 지우고 새로 만드는 대신 원래 행의 시간만 바꾼다 — 과제 연결(assignment_id)·
// 시험 공부 표시(exam_kind)가 그대로 유지된다.
export async function applyMovesInPlace(supabase: TypedClient, moves: StudyBlockMove[]): Promise<void> {
  const userId = await requireUserId(supabase);
  const extraInserts: ScheduleBlockInsert[] = [];
  for (const { block, placed } of moves) {
    const [first, ...rest] = placed;
    if (!first) continue;
    const { error } = await supabase
      .from("schedule_blocks")
      .update({ starts_at: first.startsAt, ends_at: first.endsAt, is_ai_placed: true, placement_reasons: first.reasons })
      .eq("id", block.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    extraInserts.push(...rest.map((extra) => extraInsert(userId, block, extra)));
  }
  await saveRebalancedBlocks(supabase, extraInserts);
  await markBlocksRebalanced(
    supabase,
    moves.filter(({ placed }) => placed.length > 0).map(({ block }) => block.id)
  );
}

// 이미 지나간(못 한) 공부를 옮길 때: 원래 행은 "미완료"로 남기고(리포트·실행률 기록) 새 시간에 새로 만든다
// — 집중 모드의 "미완료 → 다시 배치"와 같은 방식.
export async function applyMovesAsNewBlocks(supabase: TypedClient, moves: StudyBlockMove[]): Promise<void> {
  const userId = await requireUserId(supabase);
  const inserts = moves.flatMap(({ block, placed }) => placed.map((each) => extraInsert(userId, block, each)));
  await saveRebalancedBlocks(supabase, inserts);
  await markBlocksReplaced(
    supabase,
    moves.filter(({ placed }) => placed.length > 0).map(({ block }) => block.id)
  );
}
