import { readSchedulePages } from "@/lib/supabase/readSchedulePages";
import { refreshGoogle } from "@/lib/google-calendar/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import {
  isImportedAllDayEvent,
  placeStudyBlocks,
  type PlacedBlock,
  type PlacementTask,
} from "@/lib/scheduling/placeStudyBlocks";
import { planDeadlineSqueeze } from "@/lib/scheduling/deadlineSqueeze";
import {
  applyMovesInPlace,
  attachAssignmentDeadlines,
  loadMoveContext,
  toMovePreview,
  type StudyBlockMove,
} from "@/lib/supabase/studyBlockMoves";
import { saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadProfile, dailyMaxMinutesOf } from "@/lib/supabase/profile";
import { loadDurationCorrectionFactor } from "@/lib/supabase/durationCorrection";
import { loadTodayCheckin } from "@/lib/supabase/checkins";
import { defaultDueTime } from "@/lib/supabase/courses";
import { todayDateOnly, addMinutesToIso } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;
type QuickTaskInsert = Database["public"]["Tables"]["quick_tasks"]["Insert"];
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];
type AssignmentInsert = Database["public"]["Tables"]["assignments"]["Insert"];

export type QuickTaskDraft = {
  title: string;
  category: "course" | "club" | "appointment" | "other";
  courseId: string | null;
  dueAt: string | null; // null이면 "오늘 + 며칠 뒤"를 기본 마감일로 쓴다
  estimatedMinutes: number | null; // null이면 기본 60분을 쓴다
  prefersSplit: boolean;
  // true면 과제(+있으면 assignments 행)만 등록하고, 공부 시간은 전혀 자동 배치하지 않는다 —
  // "수행 방식"에서 "배치 안 함"을 고른 경우(사용자가 나중에 직접 시간을 잡고 싶을 때).
  skipPlacement?: boolean;
  source: "voice" | "photo" | "manual";
  rawInput: string | null;
};

// 과목 평가 비율과 무관한 개인 할 일이라, 배치 우선순위 계산용으로 중간값을 쓴다.
const DEFAULT_GRADE_WEIGHT = 50;
const DEFAULT_ESTIMATED_MINUTES = 60;
const DEFAULT_DUE_DAYS_AHEAD = 3;

function fallbackDueDate(): string {
  const date = new Date(`${todayDateOnly()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + DEFAULT_DUE_DAYS_AHEAD);
  return date.toISOString().slice(0, 10);
}

export type QuickTaskPlan = { placed: PlacedBlock[]; unplacedMinutes: number };

// squeeze: 마감이 가까워 다 못 넣었을 때 "마감이 더 늦은 공부를 미루면" 이렇게 넣을 수 있다는 안.
// 미룰지는 사용자가 결과 화면에서 고른다. 미뤄도 더 넣을 수 없으면 null.
export type QuickTaskPlacement = QuickTaskPlan & {
  squeeze: (QuickTaskPlan & { moves: StudyBlockMove[] }) | null;
};

function unplacedMinutesOf(result: { unplaced: { remainingMinutes: number }[] }): number {
  return result.unplaced.reduce((sum, task) => sum + task.remainingMinutes, 0);
}

// "과목 관련"으로 등록한 일정이면 assignments에도 같이 기록한다 — 안 그러면 실제 공부 시간은
// 캘린더에 잡히는데, "다가오는 과제"나 과목 상세의 과제 목록에는 하나도 안 뜨는 반쪽짜리 상태가 된다.
// 과목을 안 골랐거나(courseId 없음) "과목 관련"이 아니면(약속·동아리·기타) 아무것도 안 하고 null을 반환한다.
// 방금 만든 과제의 id를 돌려줘서, 호출한 쪽이 schedule_blocks.assignment_id로 그대로 연결할 수 있게 한다
// — 이 연결이 있어야 나중에 캘린더에서 그 일정을 탭했을 때 "마감일 바꾸기"가 진짜로 이 과제를 고치게 된다.
// dueAt에 시각이 실려 있으면(음성/사진에서 "5시까지" 처럼 언급된 경우) 그대로 쓰고,
// 없으면 defaultDueTime이 23:59로 채운다.
export async function maybeCreateAssignmentForQuickTask(
  supabase: TypedClient,
  draft: QuickTaskDraft
): Promise<string | null> {
  if (draft.category !== "course" || !draft.courseId) return null;

  const dueDate = draft.dueAt ? draft.dueAt.slice(0, 10) : null;
  const dueTimeFromDraft = draft.dueAt ? draft.dueAt.slice(11, 16) : null;
  const insertPayload: AssignmentInsert = {
    course_id: draft.courseId,
    title: draft.title,
    due_date: dueDate,
    due_time: defaultDueTime(dueDate, dueTimeFromDraft),
  };

  const { data, error } = await supabase.from("assignments").insert(insertPayload).select("id").single();
  if (error || !data) {
    throw new Error(error?.message ?? "과제를 만들지 못했어요.");
  }
  return data.id;
}

// 아직 아무것도 저장하지 않은 상태에서 "빈 시간 어디에 들어갈지"만 미리 계산한다 (DB에 쓰지 않음).
// assignmentId를 넘기면 그 값이 그대로 PlacedBlock.taskId로 나와서, 확정 시 schedule_blocks.assignment_id로
// 이어붙일 수 있다 — 안 넘기면(아직 과제를 안 만든 미리보기 단계) 임시 id를 쓴다.
export async function previewQuickTaskPlacement(
  supabase: TypedClient,
  draft: QuickTaskDraft,
  options?: { assignmentId?: string | null }
): Promise<QuickTaskPlacement> {
  await refreshGoogle();
  const semester = await loadSemester(supabase);
  if (!semester) {
    throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");
  }

  const { data: existingBlocks, error } = await readSchedulePages((from,to)=>supabase
    .from("schedule_blocks")
    .select("starts_at, ends_at, tone, calendar_import_id").order("id").range(from,to));

  if (error) {
    throw new Error(error.message);
  }

  const dueDate = draft.dueAt ? draft.dueAt.slice(0, 10) : fallbackDueDate();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [profile, correctionFactor, todayCheckin] = await Promise.all([
    loadProfile(supabase),
    user ? loadDurationCorrectionFactor(supabase, user.id) : Promise.resolve(1),
    loadTodayCheckin(supabase).catch(() => null),
  ]);
  // 사용자가 직접 고른 시간("1시간")은 그대로 지키고, 고르지 않아 기본값을 쓸 때만 개인화 보정을 곱한다
  // — 고른 값과 다른 길이로 배치되면 오히려 헷갈린다.
  const estimatedMinutes = draft.estimatedMinutes ?? Math.round(DEFAULT_ESTIMATED_MINUTES * correctionFactor);
  // "한 번에"를 골랐으면 쪼개지 않고 한 덩어리로 넣는다. 하루 최대 공부 시간보다 길어도 그 한 덩어리는
  // 들어갈 수 있게 상한을 그만큼 올린다 (빠른 입력은 이 일 하나만 배치하므로 다른 공부에는 영향이 없다).
  const oneSession = !draft.prefersSplit;
  const dailyMaxMinutes = oneSession
    ? Math.max(dailyMaxMinutesOf(profile), estimatedMinutes)
    : dailyMaxMinutesOf(profile);
  const task: PlacementTask = {
    id: options?.assignmentId ?? "quick-task-preview",
    courseId: draft.courseId ?? "",
    title: draft.title,
    dueDate,
    gradeWeight: DEFAULT_GRADE_WEIGHT,
    estimatedMinutes,
    ...(oneSession ? { sessionMinutes: estimatedMinutes } : {}),
  };
  const now = new Date().toISOString();
  const base = {
    semester,
    fixedBlocks: (existingBlocks ?? []).filter((block) => !isImportedAllDayEvent(block)).map((block) => ({
      startsAt: block.starts_at,
      endsAt: block.ends_at,
      tone: block.tone,
    })),
    dailyMaxMinutes,
    // 오늘 컨디션에 따라 오늘 새로 넣는 양만 살짝 달라진다(placeStudyBlocks의 conditionMultiplier).
    todayFatigueScore: todayCheckin?.fatigueScore ?? null,
    sleep: profile?.sleep,
    now,
  };

  // 평소엔 마감 전날까지만 넣는다. 다 못 넣었으면 마감 당일(마감 시각 전)까지 찾아본다.
  let result = placeStudyBlocks({ ...base, tasks: [task] });
  if (result.unplaced.length > 0 && draft.dueAt) {
    const untilDeadline = placeStudyBlocks({ ...base, tasks: [{ ...task, deadlineAt: draft.dueAt }] });
    if (unplacedMinutesOf(untilDeadline) < unplacedMinutesOf(result)) result = untilDeadline;
  }
  const placement: QuickTaskPlan = { placed: result.placed, unplacedMinutes: unplacedMinutesOf(result) };
  if (placement.unplacedMinutes === 0 || !draft.dueAt) return { ...placement, squeeze: null };

  // 그래도 모자라면 마감이 더 늦은 공부를 미루는 안을 만든다. 시험 공부는 시험 시각을 여기서 몰라 미루지 않는다.
  const context = await loadMoveContext(supabase);
  const allBlocks = await attachAssignmentDeadlines(supabase, context.blocks);
  const squeeze = planDeadlineSqueeze({
    semester,
    allBlocks,
    protectedIds: new Set(allBlocks.filter((block) => block.examKind).map((block) => block.id)),
    task: { ...task, deadlineAt: draft.dueAt },
    dailyMaxMinutes,
    todayFatigueScore: base.todayFatigueScore,
    sleep: profile?.sleep,
    now,
  });
  if (!squeeze || squeeze.unplacedMinutes >= placement.unplacedMinutes) return { ...placement, squeeze: null };
  const { moves } = toMovePreview({ moves: squeeze.moves, stuckBlockIds: [], expiredBlockIds: [] }, allBlocks);
  return { ...placement, squeeze: { placed: squeeze.placed, unplacedMinutes: squeeze.unplacedMinutes, moves } };
}

// 확정 시: quick_tasks에 저장하고, 같은 방식으로 다시 배치를 계산해서 schedule_blocks에 실제로 저장한다.
// options.squeeze: 결과 화면에서 "덜 급한 공부 미루기"를 골랐을 때 — 그 안대로 공부를 옮기고 넣는다.
// options.remainder: 못 넣은 시간을 사용자가 직접 고른 시각에 한 덩어리로 넣는다.
export async function confirmQuickTask(
  supabase: TypedClient,
  draft: QuickTaskDraft,
  options: { squeeze?: boolean; remainder?: { startsAt: string; minutes: number } } = {}
): Promise<QuickTaskPlacement> {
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

  // "배치 안 함"을 골랐으면 과제(위에서 이미 만듦)만 등록하고, 공부 시간은 전혀 자동으로
  // 배치하지 않는다 — 나중에 사용자가 직접 시간을 잡을 수 있게 비워둔다.
  if (draft.skipPlacement) {
    return { placed: [], unplacedMinutes: 0, squeeze: null };
  }

  const placement = await previewQuickTaskPlacement(supabase, draft, { assignmentId });
  const plan = options.squeeze && placement.squeeze ? placement.squeeze : placement;
  if (placement.squeeze && plan === placement.squeeze) {
    await applyMovesInPlace(supabase, placement.squeeze.moves);
  }

  const inserts: ScheduleBlockInsert[] = plan.placed.map((block) => ({
    user_id: user.id,
    course_id: draft.courseId,
    assignment_id: assignmentId,
    title: block.title,
    tone: "study",
    starts_at: block.startsAt,
    ends_at: block.endsAt,
    is_ai_placed: true,
    placement_reasons: block.reasons,
  }));
  if (options.remainder) {
    inserts.push({
      user_id: user.id,
      course_id: draft.courseId,
      assignment_id: assignmentId,
      title: draft.title,
      tone: "study",
      starts_at: options.remainder.startsAt,
      ends_at: addMinutesToIso(options.remainder.startsAt, options.remainder.minutes),
      is_ai_placed: false,
    });
  }
  if (inserts.length > 0) {
    await saveScheduleBlocks(supabase, inserts);
  }

  return placement;
}

// 약속은 "빈 시간을 찾아 배치"할 대상이 아니라 이미 정해진 시각에 있는 일이라, AI 자동 배치를
// 거치지 않고 dueAt(=약속 시각)을 그대로 schedule_blocks의 시작 시각으로 써서 바로 확정한다.
// tone도 study가 아니라 personal — 공부 시간이 아니라 고정된 개인 일정이라서다.
export async function confirmAppointment(
  supabase: TypedClient,
  draft: QuickTaskDraft
): Promise<void> {
  if (!draft.dueAt) {
    throw new Error("약속 시각을 입력해주세요.");
  }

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
    prefers_split: false,
    source: draft.source,
    raw_input: draft.rawInput,
  };

  const { error: insertError } = await supabase.from("quick_tasks").insert(insertPayload);
  if (insertError) {
    throw new Error(insertError.message);
  }

  const endsAt = addMinutesToIso(draft.dueAt, draft.estimatedMinutes ?? DEFAULT_ESTIMATED_MINUTES);
  await saveScheduleBlocks(supabase, [
    {
      user_id: user.id,
      course_id: draft.courseId,
      title: draft.title,
      tone: "personal",
      starts_at: draft.dueAt,
      ends_at: endsAt,
      is_ai_placed: false,
    },
  ]);
}
