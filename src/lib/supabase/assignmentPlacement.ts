import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { isImportedAllDayEvent, placeStudyBlocks, type PlacedBlock } from "@/lib/scheduling/placeStudyBlocks";
import { saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadProfile, dailyMaxMinutesOf } from "@/lib/supabase/profile";
import { loadTodayCheckin } from "@/lib/supabase/checkins";
import { addDaysIso, addMinutesToIso, todayDateOnly } from "@/lib/scheduling/format";
import { planStudyBlockMoves } from "@/lib/scheduling/appointmentRebalance";
import {
  applyMovesInPlace,
  attachAssignmentDeadlines,
  loadMoveContext,
  toMovePreview,
} from "@/lib/supabase/studyBlockMoves";

type TypedClient = SupabaseClient<Database>;

// 이미 등록한 과제에 나중에 공부 시간을 잡는다 (과제 상세 → "공부 시간 잡기").
// 예전엔 공부 시간을 과제를 처음 등록할 때만 배치할 수 있어서, "배치 안 함"으로 등록했거나
// 강의계획서에서 들어온 과제는 시간을 잡을 방법이 없었다. 빠른 입력으로 다시 넣으면 같은 과제가
// 하나 더 생겨서, 여기서는 기존 과제에 그대로 연결(assignment_id)해 저장한다.

// quickTasks.ts와 같은 값 — 과목 평가 비율 대신 중간값. 하루 최대 배치량은 사용자 설정(dailyMaxMinutesOf).
const DEFAULT_GRADE_WEIGHT = 50;
// 마감일이 없는 과제는 일주일 안에서 빈 시간을 찾는다.
const NO_DUE_DATE_DAYS_AHEAD = 7;

export type AssignmentForPlacement = {
  id: string;
  courseId: string;
  title: string;
  dueDate: string | null;
  dueTime: string | null;
};

export type AssignmentStudyBlock = { id: string; startsAt: string; endsAt: string; status: string };

async function requireUserId(supabase: TypedClient): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }
  return user.id;
}

// 이 과제에 이미 잡혀 있는 공부 일정 (시간순).
export async function loadAssignmentStudyBlocks(
  supabase: TypedClient,
  assignmentId: string
): Promise<AssignmentStudyBlock[]> {
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("id, starts_at, ends_at, status")
    .eq("assignment_id", assignmentId)
    .eq("tone", "study")
    .order("starts_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((block) => ({
    id: block.id,
    startsAt: block.starts_at,
    endsAt: block.ends_at,
    status: block.status,
  }));
}

// 과제를 완료했을 때 "같이 지울까요?"라고 물어볼 공부 — 아직 시작 전이고 안 한 것만.
// 이미 끝냈거나 지나간 공부는 리포트·스트릭 기록이라 남긴다.
export function upcomingUnstartedBlocks(blocks: AssignmentStudyBlock[], now: string): AssignmentStudyBlock[] {
  return blocks.filter((block) => block.status === "scheduled" && Date.parse(block.startsAt) > Date.parse(now));
}

// 과제 완료 후 사용자가 "지우기"를 고르면 남은 공부 일정을 지운다 — 안 지우면 끝낸 과제의 공부가
// 캘린더에 남고, 그 시간에 집중 시작 알림까지 와서 "무시"로 잘못 세진다.
export async function deleteUpcomingAssignmentStudyBlocks(supabase: TypedClient, assignmentId: string): Promise<void> {
  const { error } = await supabase
    .from("schedule_blocks")
    .delete()
    .eq("assignment_id", assignmentId)
    .eq("tone", "study")
    .eq("status", "scheduled")
    .gt("starts_at", new Date().toISOString());
  if (error) throw new Error(error.message);
}

// 과제 상세 "공부 시간 모두 빼기"(0055) — 아직 완료·미완료로 표시되지 않은 공부 일정을 시간과 상관없이 모두 지우고
// (지나간 것도 — 남겨 두면 홈 "못 한 공부"에서 다시 배치하라고 묻는다), 학기 공부 계획이 다시 채우지 않게 표시한다.
// 이미 한 공부 기록(완료·미완료)은 리포트·스트릭 기록이라 남긴다.
export async function removeAllPlannedStudyForAssignment(supabase: TypedClient, assignmentId: string): Promise<void> {
  const { error } = await supabase
    .from("schedule_blocks")
    .delete()
    .eq("assignment_id", assignmentId)
    .eq("tone", "study")
    .eq("status", "scheduled");
  if (error) throw new Error(error.message);
  await setAssignmentSkipStudyPlacement(supabase, assignmentId, true);
}

export async function setAssignmentSkipStudyPlacement(
  supabase: TypedClient,
  assignmentId: string,
  skip: boolean
): Promise<void> {
  const { error } = await supabase.from("assignments").update({ skip_study_placement: skip }).eq("id", assignmentId);
  if (error) throw new Error(error.message);
}

// 집중 모드에서 공부 일정을 끝냈을 때, 그게 그 과제의 마지막 공부 일정이었는지 본다.
// 맞으면(앞으로 남은 공부 일정이 없고 과제가 아직 미완료) 완료 화면에서 "과제도 끝났나요?"라고 묻는다.
export async function loadAssignmentToConfirmDone(
  supabase: TypedClient,
  blockId: string
): Promise<{ id: string; title: string; courseName: string } | null> {
  const { data: block } = await supabase.from("schedule_blocks").select("assignment_id").eq("id", blockId).maybeSingle();
  if (!block?.assignment_id) return null;

  const [{ data: assignment }, { count: remaining }] = await Promise.all([
    supabase
      .from("assignments")
      .select("id, title, is_completed, courses(name)")
      .eq("id", block.assignment_id)
      .maybeSingle(),
    supabase
      .from("schedule_blocks")
      .select("id", { count: "exact", head: true })
      .eq("assignment_id", block.assignment_id)
      .eq("tone", "study")
      .eq("status", "scheduled")
      .gt("starts_at", new Date().toISOString()),
  ]);
  if (!assignment || assignment.is_completed || (remaining ?? 0) > 0) return null;
  return {
    id: assignment.id,
    title: assignment.title,
    courseName: (assignment.courses as { name: string } | null)?.name ?? "",
  };
}

// 과제 마감을 앞당겼을 때, 새 마감보다 늦게 끝나는 (아직 안 한) 공부 일정.
export function blocksAfterDeadline(
  blocks: AssignmentStudyBlock[],
  deadlineAt: string,
  now: string
): AssignmentStudyBlock[] {
  return upcomingUnstartedBlocks(blocks, now).filter((block) => Date.parse(block.endsAt) > Date.parse(deadlineAt));
}

export function assignmentDeadlineAt(dueDate: string, dueTime: string | null): string {
  return `${dueDate}T${(dueTime ?? "23:59").slice(0, 5)}:00+09:00`;
}

// 새 마감보다 늦은 공부 일정을 마감 전 빈 시간으로 옮긴다 (원래 행의 시간만 바꿈).
// 마감은 이미 저장된 값을 DB에서 다시 읽어 쓴다. 옮긴 개수와 자리가 없어 그대로 둔 개수를 돌려준다.
export async function moveAssignmentBlocksBeforeDeadline(
  supabase: TypedClient,
  assignmentId: string
): Promise<{ movedCount: number; leftCount: number }> {
  const context = await loadMoveContext(supabase);
  const ownBlocks = await attachAssignmentDeadlines(
    supabase,
    context.blocks.filter((block) => block.assignmentId === assignmentId && block.tone === "study")
  );
  const late = ownBlocks.filter(
    (block) =>
      block.deadlineAt &&
      block.status === "scheduled" &&
      Date.parse(block.startsAt) > Date.parse(context.now) &&
      Date.parse(block.endsAt) > Date.parse(block.deadlineAt)
  );
  if (late.length === 0) return { movedCount: 0, leftCount: 0 };

  const plan = planStudyBlockMoves({
    semester: context.semester,
    allBlocks: context.blocks,
    blocksToMove: late,
    dailyMaxMinutes: context.dailyMaxMinutes,
    sleep: context.sleep,
    now: context.now,
  });
  const preview = toMovePreview(plan, late);
  await applyMovesInPlace(supabase, preview.moves);
  return { movedCount: preview.moves.length, leftCount: preview.stuck.length + preview.expired.length };
}

// 빈 시간 어디에 들어갈지만 계산한다 (DB에 쓰지 않음). 다 못 넣으면 unplacedMinutes에 남은 시간이 온다.
export async function previewAssignmentPlacement(
  supabase: TypedClient,
  assignment: AssignmentForPlacement,
  minutes: number
): Promise<{ placed: PlacedBlock[]; unplacedMinutes: number }> {
  const today = todayDateOnly();
  if (assignment.dueDate && assignment.dueDate < today) {
    throw new Error("마감일이 이미 지났어요. 마감일을 먼저 고쳐주세요.");
  }

  const [semester, profile, todayCheckin] = await Promise.all([
    loadSemester(supabase),
    loadProfile(supabase),
    loadTodayCheckin(supabase).catch(() => null),
  ]);
  if (!semester) {
    throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");
  }

  const { data: existingBlocks, error } = await supabase
    .from("schedule_blocks")
    .select("starts_at, ends_at, tone, calendar_import_id");
  if (error) throw new Error(error.message);

  const result = placeStudyBlocks({
    semester,
    fixedBlocks: (existingBlocks ?? [])
      .filter((block) => !isImportedAllDayEvent(block))
      .map((block) => ({ startsAt: block.starts_at, endsAt: block.ends_at, tone: block.tone })),
    // 오늘 컨디션에 따라 오늘 새로 넣는 양만 살짝 달라진다(placeStudyBlocks의 conditionMultiplier).
    todayFatigueScore: todayCheckin?.fatigueScore ?? null,
    tasks: [
      {
        id: assignment.id,
        courseId: assignment.courseId,
        title: assignment.title,
        dueDate: assignment.dueDate ?? addDaysIso(today, NO_DUE_DATE_DAYS_AHEAD),
        // 마감 시각을 알면 그 전까지만 넣는다 (마감 당일 밤 제출이면 당일 낮도 쓸 수 있게).
        deadlineAt: assignment.dueDate
          ? `${assignment.dueDate}T${assignment.dueTime ?? "23:59"}:00+09:00`
          : undefined,
        gradeWeight: DEFAULT_GRADE_WEIGHT,
        estimatedMinutes: minutes,
      },
    ],
    dailyMaxMinutes: dailyMaxMinutesOf(profile),
    sleep: profile?.sleep,
  });

  return {
    placed: result.placed,
    unplacedMinutes: result.unplaced.reduce((sum, task) => sum + task.remainingMinutes, 0),
  };
}

export async function confirmAssignmentPlacement(
  supabase: TypedClient,
  assignment: AssignmentForPlacement,
  placed: PlacedBlock[]
): Promise<void> {
  if (placed.length === 0) return;
  const userId = await requireUserId(supabase);
  // 공부 시간을 다시 잡았으니 "공부 시간 안 잡기" 표시를 푼다(0055).
  await setAssignmentSkipStudyPlacement(supabase, assignment.id, false);
  await saveScheduleBlocks(
    supabase,
    placed.map((block) => ({
      user_id: userId,
      course_id: assignment.courseId,
      assignment_id: assignment.id,
      title: assignment.title,
      tone: "study",
      starts_at: block.startsAt,
      ends_at: block.endsAt,
      is_ai_placed: true,
      placement_reasons: block.reasons,
    }))
  );
}

// 사용자가 주간 시간표에서 직접 고른 시간으로 하나 잡는다.
export async function confirmAssignmentManual(
  supabase: TypedClient,
  assignment: AssignmentForPlacement,
  startsAt: string,
  minutes: number
): Promise<void> {
  const userId = await requireUserId(supabase);
  await setAssignmentSkipStudyPlacement(supabase, assignment.id, false);
  await saveScheduleBlocks(supabase, [
    {
      user_id: userId,
      course_id: assignment.courseId,
      assignment_id: assignment.id,
      title: assignment.title,
      tone: "study",
      starts_at: startsAt,
      ends_at: addMinutesToIso(startsAt, minutes),
      is_ai_placed: false,
    },
  ]);
}
