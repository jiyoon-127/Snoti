import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { PlacedBlock } from "@/lib/scheduling/placeStudyBlocks";
import {
  findDisplacedStudyBlocks,
  planAppointmentRebalance,
  type AppointmentRange,
} from "@/lib/scheduling/appointmentRebalance";
import { confirmAppointment, type QuickTaskDraft } from "@/lib/supabase/quickTasks";
import { saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadProfile } from "@/lib/supabase/profile";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

// rebalance.ts / quickTasks.ts와 같은 하루 최대 학습 배치량.
const DAILY_MAX_MINUTES = 180;

export type AppointmentMoveBlock = {
  id: string;
  title: string;
  courseId: string | null;
  courseName?: string;
  assignmentId: string | null;
  examKind: "midterm" | "final" | null;
  startsAt: string;
  endsAt: string;
};

export type AppointmentRebalancePreview = {
  moves: { block: AppointmentMoveBlock; placed: PlacedBlock[] }[];
  stuck: AppointmentMoveBlock[];
};

// 약속 시간과 겹치는 공부를 찾아서 "어디로 옮길지"만 계산한다 (DB에 쓰지 않음).
export async function previewAppointmentRebalance(
  supabase: TypedClient,
  appointment: AppointmentRange
): Promise<AppointmentRebalancePreview> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: blocks, error } = await supabase
    .from("schedule_blocks")
    .select("id, title, tone, status, is_locked, starts_at, ends_at, course_id, assignment_id, exam_kind, courses(name)")
    .eq("user_id", user.id);
  if (error) throw new Error(error.message);

  const now = new Date().toISOString();
  const candidates = (blocks ?? []).map((block) => ({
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
    deadlineAt: null as string | null,
  }));

  const displaced = findDisplacedStudyBlocks(candidates, appointment, now);
  if (displaced.length === 0) return { moves: [], stuck: [] };

  // 과제에 연결된 공부는 그 과제 마감 전까지만 옮긴다.
  const assignmentIds = [...new Set(displaced.flatMap((block) => (block.assignmentId ? [block.assignmentId] : [])))];
  if (assignmentIds.length > 0) {
    const { data: assignments } = await supabase
      .from("assignments")
      .select("id, due_date, due_time")
      .in("id", assignmentIds);
    const deadlineById = new Map(
      (assignments ?? []).flatMap((assignment) =>
        assignment.due_date
          ? [[assignment.id, `${assignment.due_date}T${(assignment.due_time ?? "23:59").slice(0, 5)}:00+09:00`] as const]
          : []
      )
    );
    for (const block of displaced) {
      block.deadlineAt = block.assignmentId ? deadlineById.get(block.assignmentId) ?? null : null;
    }
  }

  const [semester, profile] = await Promise.all([loadSemester(supabase), loadProfile(supabase)]);
  if (!semester) {
    throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");
  }

  const plan = planAppointmentRebalance({
    semester,
    appointment,
    allBlocks: candidates,
    displaced,
    dailyMaxMinutes: DAILY_MAX_MINUTES,
    sleep: profile?.sleep,
    now,
  });

  const byId = new Map(displaced.map((block) => [block.id, block]));
  const toMoveBlock = (id: string): AppointmentMoveBlock => {
    const block = byId.get(id)!;
    return {
      id: block.id,
      title: block.title,
      courseId: block.courseId,
      courseName: block.courseName,
      assignmentId: block.assignmentId,
      examKind: block.examKind,
      startsAt: block.startsAt,
      endsAt: block.endsAt,
    };
  };

  return {
    moves: plan.moves.map((move) => ({ block: toMoveBlock(move.blockId), placed: move.placed })),
    stuck: plan.stuckBlockIds.map(toMoveBlock),
  };
}

// 약속을 저장하고, 미리보기에서 계산한 대로 겹치던 공부를 옮긴다. 옮기는 공부는 지우고 새로 만드는 대신
// 원래 행의 시간만 바꾼다 — 과제 연결(assignment_id)·시험 공부 표시(exam_kind)가 그대로 유지된다.
export async function confirmAppointmentWithRebalance(
  supabase: TypedClient,
  draft: QuickTaskDraft,
  preview: AppointmentRebalancePreview | null
): Promise<void> {
  await confirmAppointment(supabase, draft);
  if (!preview || preview.moves.length === 0) return;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const extraInserts: ScheduleBlockInsert[] = [];
  for (const { block, placed } of preview.moves) {
    const [first, ...rest] = placed;
    if (!first) continue;
    const { error } = await supabase
      .from("schedule_blocks")
      .update({
        starts_at: first.startsAt,
        ends_at: first.endsAt,
        is_ai_placed: true,
        placement_reasons: first.reasons,
      })
      .eq("id", block.id)
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);

    for (const extra of rest) {
      extraInserts.push({
        user_id: user.id,
        course_id: block.courseId,
        assignment_id: block.assignmentId,
        exam_kind: block.examKind,
        title: block.title,
        tone: "study",
        starts_at: extra.startsAt,
        ends_at: extra.endsAt,
        is_ai_placed: true,
        placement_reasons: extra.reasons,
      });
    }
  }
  if (extraInserts.length > 0) await saveScheduleBlocks(supabase, extraInserts);
}
