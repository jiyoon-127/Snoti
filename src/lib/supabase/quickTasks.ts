import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { placeStudyBlocks, type PlacedBlock } from "@/lib/scheduling/placeStudyBlocks";
import { saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadProfile } from "@/lib/supabase/profile";
import { loadDurationCorrectionFactor } from "@/lib/supabase/durationCorrection";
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
const DAILY_MAX_MINUTES = 180;

function fallbackDueDate(): string {
  const date = new Date(`${todayDateOnly()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + DEFAULT_DUE_DAYS_AHEAD);
  return date.toISOString().slice(0, 10);
}

export type QuickTaskPlacement = { placed: PlacedBlock[]; unplaced: boolean };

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
  const semester = await loadSemester(supabase);
  if (!semester) {
    throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");
  }

  const { data: existingBlocks, error } = await supabase
    .from("schedule_blocks")
    .select("starts_at, ends_at");

  if (error) {
    throw new Error(error.message);
  }

  const dueDate = draft.dueAt ? draft.dueAt.slice(0, 10) : fallbackDueDate();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [profile, correctionFactor] = await Promise.all([
    loadProfile(supabase),
    user ? loadDurationCorrectionFactor(supabase, user.id) : Promise.resolve(1),
  ]);
  // 사용자가 직접 고른 시간("1시간")은 그대로 지키고, 고르지 않아 기본값을 쓸 때만 개인화 보정을 곱한다
  // — 고른 값과 다른 길이로 배치되면 오히려 헷갈린다.
  const estimatedMinutes = draft.estimatedMinutes ?? Math.round(DEFAULT_ESTIMATED_MINUTES * correctionFactor);

  const result = placeStudyBlocks({
    semester,
    fixedBlocks: (existingBlocks ?? []).map((block) => ({
      startsAt: block.starts_at,
      endsAt: block.ends_at,
    })),
    tasks: [
      {
        id: options?.assignmentId ?? "quick-task-preview",
        courseId: draft.courseId ?? "",
        title: draft.title,
        dueDate,
        gradeWeight: DEFAULT_GRADE_WEIGHT,
        estimatedMinutes,
      },
    ],
    dailyMaxMinutes: DAILY_MAX_MINUTES,
    sleep: profile?.sleep,
  });

  return { placed: result.placed, unplaced: result.unplaced.length > 0 };
}

// 확정 시: quick_tasks에 저장하고, 같은 방식으로 다시 배치를 계산해서 schedule_blocks에 실제로 저장한다.
export async function confirmQuickTask(
  supabase: TypedClient,
  draft: QuickTaskDraft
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
    return { placed: [], unplaced: false };
  }

  const placement = await previewQuickTaskPlacement(supabase, draft, { assignmentId });

  if (placement.placed.length > 0) {
    const inserts: ScheduleBlockInsert[] = placement.placed.map((block) => ({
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
