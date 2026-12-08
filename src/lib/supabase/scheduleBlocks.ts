import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { ClassMeeting } from "@/components/features/syllabus/course";
import { todayDateOnly, toDateOnly, toMinutes } from "@/lib/scheduling/format";
import { computeUserStats, type CompletedBlockSample } from "@/lib/scheduling/computeUserStats";
import { logPilotEvent } from "@/lib/supabase/pilotEvents";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];
type ScheduleBlockRow = Database["public"]["Tables"]["schedule_blocks"]["Row"];
type ScheduleBlockUpdate = Database["public"]["Tables"]["schedule_blocks"]["Update"];
type CompletionMethod = NonNullable<ScheduleBlockRow["completion_method"]>;

// 완료·미완료를 기록할 때 "어떻게 기록했는지"(집중 모드 / 앱 없이 완료 / 즉석 기록)도 남긴다 — 파일럿의
// 학습 이행률에서 둘을 나눠 보고, 즉석 기록은 미리 계획한 공부가 아니라 분모에서 빼기 위함(0043).
// 0043 마이그레이션 전이라 그 칸이 없으면 칸만 빼고 다시 저장한다 — 완료 기록 자체가 막히면 안 된다.
function isMissingCompletionMethodColumn(message: string): boolean {
  return message.includes("completion_method");
}

async function updateStudyResult(
  supabase: TypedClient,
  blockId: string,
  update: ScheduleBlockUpdate,
  method: CompletionMethod
): Promise<void> {
  const first = await supabase
    .from("schedule_blocks")
    .update({ ...update, completion_method: method })
    .eq("id", blockId);
  if (!first.error) return;
  if (!isMissingCompletionMethodColumn(first.error.message)) throw new Error(first.error.message);
  const { error } = await supabase.from("schedule_blocks").update(update).eq("id", blockId);
  if (error) throw new Error(error.message);
}

export type ClassBlockCourseInput = {
  courseId: string;
  courseName: string;
  meetings: ClassMeeting[];
};

// 한국 시간(KST, UTC+9) 고정 오프셋으로 날짜+시각을 timestamptz 문자열로 만든다.
// 서버가 어떤 시간대에서 돌든(예: Vercel의 기본 UTC) 항상 같은 결과가 나오게 하기 위함.
function toKstIso(dateIso: string, time: string): string {
  return `${dateIso}T${time}:00+09:00`;
}

function eachDateInRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cursor.getTime() <= end.getTime()) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function weekdayOf(dateIso: string): number {
  return new Date(`${dateIso}T00:00:00Z`).getUTCDay();
}

// 학기 기간 동안 매주 반복되는 수업 schedule_blocks 행을 만든다 (순수 함수 — DB 접근 없음).
export function generateClassBlocks(
  semester: { startDate: string; endDate: string },
  courses: ClassBlockCourseInput[],
  userId: string
): ScheduleBlockInsert[] {
  const dates = eachDateInRange(semester.startDate, semester.endDate);
  const blocks: ScheduleBlockInsert[] = [];

  for (const course of courses) {
    for (const meeting of course.meetings) {
      for (const date of dates) {
        if (weekdayOf(date) !== meeting.weekday) continue;
        blocks.push({
          user_id: userId,
          course_id: course.courseId,
          title: course.courseName,
          tone: "class",
          starts_at: toKstIso(date, meeting.startTime),
          ends_at: toKstIso(date, meeting.endTime),
          is_ai_placed: false,
        });
      }
    }
  }

  return blocks;
}

export async function saveScheduleBlocks(
  supabase: TypedClient,
  blocks: ScheduleBlockInsert[]
): Promise<void> {
  if (blocks.length === 0) return;

  const { error } = await supabase.from("schedule_blocks").insert(blocks);
  if (error) {
    throw new Error(error.message);
  }
}

// 재조정으로 만든 공부를 저장한다 — 리포트가 "다시 배치한 공부 중 실제로 한 것"을 셀 수 있게 표시를 남긴다(0044).
// 마이그레이션 전이라 칸이 없으면 표시만 빼고 저장한다 — 재배치 자체가 막히면 안 된다.
export async function saveRebalancedBlocks(supabase: TypedClient, blocks: ScheduleBlockInsert[]): Promise<void> {
  if (blocks.length === 0) return;
  const rebalancedAt = new Date().toISOString();
  const { error } = await supabase
    .from("schedule_blocks")
    .insert(blocks.map((block) => ({ ...block, rebalanced_at: rebalancedAt })));
  if (!error) return;
  if (!error.message.includes("rebalanced_at")) throw new Error(error.message);
  await saveScheduleBlocks(supabase, blocks);
}

// 재조정으로 시간이 옮겨진 공부에 표시를 남긴다. 측정용 표시라 실패해도 재배치는 그대로 둔다.
export async function markBlocksRebalanced(supabase: TypedClient, blockIds: string[]): Promise<void> {
  if (blockIds.length === 0) return;
  await supabase.from("schedule_blocks").update({ rebalanced_at: new Date().toISOString() }).in("id", blockIds);
}

// 새 공부로 다시 배치되어 대체된 원래 공부에 표시를 남긴다 — 이행률에서 예정 시간이 이중으로 세어지지 않게.
export async function markBlocksReplaced(supabase: TypedClient, blockIds: string[]): Promise<void> {
  if (blockIds.length === 0) return;
  await supabase.from("schedule_blocks").update({ replaced_by_rebalance: true }).in("id", blockIds);
}

// 과목 상세 화면에서 수업 시간을 나중에 추가/수정했을 때 쓴다 — generateClassBlocks는
// saveCourses(최초 저장) 시점에만 한 번 호출되기 때문에, 그 이후 수업 시간을 바꿔도 실제
// 캘린더 일정(class 톤 schedule_blocks)은 저절로 안 바뀐다. 이 함수가 그 과목의 기존 수업
// 일정을 전부 지우고 지금 수업 시간 기준으로 학기 전체를 다시 만든다.
export async function regenerateClassBlocksForCourse(
  supabase: TypedClient,
  params: {
    courseId: string;
    courseName: string;
    meetings: ClassMeeting[];
    semester: { startDate: string; endDate: string };
  }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  // 기존(수업으로 자동 생성된) 블록의 id만 먼저 기억해둔다 — AI가 배치한 study 블록이나
  // 개인 일정은 안 건드린다. 여기서 바로 지우지 않는 이유는 아래 참고.
  const { data: existingBlocks, error: existingError } = await supabase
    .from("schedule_blocks")
    .select("id")
    .eq("course_id", params.courseId)
    .eq("tone", "class");
  if (existingError) {
    throw new Error(existingError.message);
  }

  // 반드시 "새 블록 먼저 만들기 -> 성공하면 그제서야 옛 블록 지우기" 순서로 한다.
  // 예전엔 먼저 지우고 나서 새로 만들었는데, 그 사이에 insert가 실패하면(네트워크 오류 등)
  // 옛 일정은 이미 지워지고 새 일정은 안 만들어져서 그 과목 수업 일정이 통째로 사라지는
  // 실제 버그가 있었다 — 순서를 바꾸면 중간에 실패해도 최소한 기존 일정은 남아있다.
  const newBlocks = generateClassBlocks(
    params.semester,
    [{ courseId: params.courseId, courseName: params.courseName, meetings: params.meetings }],
    user.id
  );
  await saveScheduleBlocks(supabase, newBlocks);

  const staleIds = (existingBlocks ?? []).map((row) => row.id);
  if (staleIds.length > 0) {
    const { error: deleteError } = await supabase.from("schedule_blocks").delete().in("id", staleIds);
    if (deleteError) {
      throw new Error(deleteError.message);
    }
  }
}

export type RoutineBlockInput = {
  routineId: string;
  routineName: string;
  meetings: ClassMeeting[];
};

// 과외·동아리처럼 과목은 아니지만 매주 반복되는 일정 — generateClassBlocks와 완전히 같은 구조고
// tone만 'routine'으로 다르다.
export function generateRoutineBlocks(
  semester: { startDate: string; endDate: string },
  routines: RoutineBlockInput[],
  userId: string
): ScheduleBlockInsert[] {
  const dates = eachDateInRange(semester.startDate, semester.endDate);
  const blocks: ScheduleBlockInsert[] = [];

  for (const routine of routines) {
    for (const meeting of routine.meetings) {
      for (const date of dates) {
        if (weekdayOf(date) !== meeting.weekday) continue;
        blocks.push({
          user_id: userId,
          routine_id: routine.routineId,
          title: routine.routineName,
          tone: "routine",
          starts_at: toKstIso(date, meeting.startTime),
          ends_at: toKstIso(date, meeting.endTime),
          is_ai_placed: false,
        });
      }
    }
  }

  return blocks;
}

// 정기 일정 상세 화면에서 이름/시간을 나중에 고쳤을 때 쓴다 — regenerateClassBlocksForCourse와
// 같은 "새로 만들고 나서 옛 걸 지우는" 안전한 순서를 그대로 따른다.
export async function regenerateRoutineBlocksForRoutine(
  supabase: TypedClient,
  params: {
    routineId: string;
    routineName: string;
    meetings: ClassMeeting[];
    semester: { startDate: string; endDate: string };
  }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: existingBlocks, error: existingError } = await supabase
    .from("schedule_blocks")
    .select("id")
    .eq("routine_id", params.routineId)
    .eq("tone", "routine");
  if (existingError) {
    throw new Error(existingError.message);
  }

  const newBlocks = generateRoutineBlocks(
    params.semester,
    [{ routineId: params.routineId, routineName: params.routineName, meetings: params.meetings }],
    user.id
  );
  await saveScheduleBlocks(supabase, newBlocks);

  const staleIds = (existingBlocks ?? []).map((row) => row.id);
  if (staleIds.length > 0) {
    const { error: deleteError } = await supabase.from("schedule_blocks").delete().in("id", staleIds);
    if (deleteError) {
      throw new Error(deleteError.message);
    }
  }
}

// 화면(WeekGrid/DayAgenda/TodaySchedule 등)이 그대로 쓸 수 있는 모양으로 정리한 일정 블록.
export type UiScheduleBlock = {
  id: string;
  startsAt: string;
  endsAt: string;
  tone: ScheduleBlockRow["tone"];
  title: string;
  courseId?: string | null;
  courseName?: string;
  routineId?: string | null;
  assignmentId?: string | null;
  isAiPlaced: boolean;
  isLocked?: boolean;
  examKind?: "midterm" | "final" | null;
  status: ScheduleBlockRow["status"];
  reasons?: { tag: string; description: string }[];
  possibleDuplicateOfAssignmentId?: string | null;
  possibleDuplicateAssignmentTitle?: string;
  externalCategory?: string | null;
  // non-null이면 이 블록이 가져온 캘린더 일정(마감 등) 그 자체라는 뜻 — AI가 잡은 공부 시간을
  // 사용자가 수동으로 옮기거나 나눠도 is_ai_placed는 false가 되므로, "진짜 마감 표시"는
  // is_ai_placed가 아니라 이 값으로 구분해야 한다.
  calendarImportId?: string | null;
};

type ScheduleBlockWithCourseRow = Pick<
  ScheduleBlockRow,
  | "id"
  | "starts_at"
  | "ends_at"
  | "tone"
  | "title"
  | "course_id"
  | "assignment_id"
  | "is_ai_placed"
  | "is_locked"
  | "exam_kind"
  | "status"
  | "placement_reasons"
  | "possible_duplicate_of_assignment_id"
  | "external_category"
  | "calendar_import_id"
  | "routine_id"
> & { courses: { name: string } | null; duplicate_assignment: { title: string } | null };

export function toUiScheduleBlock(row: ScheduleBlockWithCourseRow): UiScheduleBlock {
  return {
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    tone: row.tone,
    title: row.title,
    courseId: row.course_id,
    courseName: row.courses?.name ?? undefined,
    routineId: row.routine_id,
    assignmentId: row.assignment_id,
    isAiPlaced: row.is_ai_placed,
    isLocked: row.is_locked ?? false,
    examKind: row.exam_kind ?? null,
    status: row.status,
    reasons:
      (row.placement_reasons as { tag: string; description: string }[] | null) ?? undefined,
    possibleDuplicateOfAssignmentId: row.possible_duplicate_of_assignment_id,
    possibleDuplicateAssignmentTitle: row.duplicate_assignment?.title ?? undefined,
    externalCategory: row.external_category,
    calendarImportId: row.calendar_import_id,
  };
}

const SCHEDULE_BLOCK_WITH_COURSE_SELECT =
  // 새 시험 필드가 아직 없는 DB에서도 기존 홈/캘린더를 조회할 수 있다.
  "*, courses(name), duplicate_assignment:assignments!schedule_blocks_possible_duplicate_of_assignment_id_fkey(title)";

// 가져온 캘린더 일정을 "과제로 등록"하면 그 일정은 과제(마감)가 되고 화면에서는 사라진다(2026-12-02). DB 행은
// 다음 동기화가 같은 일정을 알아보는 데 쓰려고 남겨 둔다 — 지우면 다시 들어와 또 "과제로 등록할까요?"를 묻는다.
// 이 표시용 행은 화면·공부 통계·알림·자동 공부 계획 어디서도 공부로 세지 않는다.
export function isRegisteredImportMarker(block: {
  calendarImportId?: string | null;
  assignmentId?: string | null;
}): boolean {
  return Boolean(block.calendarImportId && block.assignmentId);
}

// 화면에서 쓰는 범위 조회 — from~to(둘 다 KST 날짜) 사이에 시작하는 일정을 시간순으로 가져온다.
export async function loadScheduleBlocks(
  supabase: TypedClient,
  range: { from: string; to: string }
): Promise<UiScheduleBlock[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  // RLS가 이미 "내 것만" 걸러주지만, 실수로 정책이 바뀌어도 안전하도록 명시적으로도 걸러둔다.
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select(SCHEDULE_BLOCK_WITH_COURSE_SELECT)
    .eq("user_id", user.id)
    .gte("starts_at", toKstIso(range.from, "00:00"))
    .lte("starts_at", toKstIso(range.to, "23:59"))
    .order("starts_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map(toUiScheduleBlock).filter((block) => !isRegisteredImportMarker(block));
}

// AI 배치 이유 화면(`/semester/schedule-preview/[blockId]`)에서 블록 하나만 조회할 때 쓴다.
export async function loadScheduleBlockById(
  supabase: TypedClient,
  id: string
): Promise<UiScheduleBlock | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data, error } = await supabase
    .from("schedule_blocks")
    .select(SCHEDULE_BLOCK_WITH_COURSE_SELECT)
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? toUiScheduleBlock(data) : null;
}

// 오늘 스트릭 기록을 남기고(이미 남아있으면 조용히 건너뜀), 완료 기록 기반 개인화 보정 계수를
// 재계산한다 — completeScheduleBlock(기존 일정 완료)과 logAdHocStudyBlock(즉석 집중 기록) 둘 다
// "공부를 완료 처리"하는 거라 이 뒷정리를 공유한다.
async function markTodayActiveAndRecomputeStats(
  supabase: TypedClient,
  userId: string,
  activityDate: string = todayDateOnly()
): Promise<void> {
  const { error: streakError } = await supabase.from("streak_activity").upsert(
    { user_id: userId, activity_date: activityDate },
    { onConflict: "user_id,activity_date", ignoreDuplicates: true }
  );

  if (streakError) {
    throw new Error(streakError.message);
  }

  // 완료 기록 기반 개인화 보정 계수 재계산 (명세서 #12) — 부가 기능이라, 여기서 실패해도
  // "완료 처리" 자체(위의 스트릭 저장까지)는 이미 끝난 상태이므로 사용자에게 에러를 보여주지 않고 조용히 넘어간다.
  try {
    await recomputeUserSchedulingStats(supabase, userId);
  } catch {
    // 통계 재계산 실패는 무시 — 다음 완료 시점에 다시 시도하면 된다.
  }
}

// 집중 모드에서 "완료하기"를 눌렀을 때: 블록을 완료 처리하고, 오늘 스트릭 기록을 남긴다.
// streak_activity는 (user_id, activity_date)가 unique라서, 오늘 이미 기록돼 있으면
// upsert + ignoreDuplicates로 조용히 건너뛴다 (같은 날 여러 블록을 완료해도 중복 저장 안 됨).
// 타이머를 켜자마자 끝낸 기록(1분 미만)은 저장하지 않는다 — 리포트에 "0m"짜리 과목이 생겨 헷갈렸다.
// 계획된 공부는 그대로 남아서, 실제로 따로 공부했다면 나중에 "완료" 표시를 하면 된다.
export const MIN_RECORDED_STUDY_MINUTES = 1;
export const TOO_SHORT_MESSAGE = "1분보다 짧게 집중해서 기록하지 않았어요. 조금 더 집중한 뒤 완료해 주세요.";

export async function completeScheduleBlock(
  supabase: TypedClient,
  blockId: string,
  actualMinutes: number
): Promise<void> {
  if (actualMinutes < MIN_RECORDED_STUDY_MINUTES) throw new Error(TOO_SHORT_MESSAGE);
  await updateStudyResult(supabase, blockId, { status: "completed", actual_minutes: actualMinutes }, "focus");

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  await markTodayActiveAndRecomputeStats(supabase, user.id);
}

// 스노티를 안 켜고 따로 공부했을 때 지난 공부 일정을 "완료"로 표시한다(홈 "못 한 공부" 카드, 일정 상세).
// 실제로 얼마나 했는지는 모르니 계획한 시간만큼 한 걸로 기록하고, 스트릭은 오늘이 아니라 그 공부를
// 하기로 했던 날짜에 남긴다.
export async function completeScheduleBlockWithoutFocus(supabase: TypedClient, blockId: string): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: block, error: loadError } = await supabase
    .from("schedule_blocks")
    .select("starts_at, ends_at")
    .eq("id", blockId)
    .single();
  if (loadError) throw new Error(loadError.message);

  const plannedMinutes = Math.round((Date.parse(block.ends_at) - Date.parse(block.starts_at)) / 60000);
  await updateStudyResult(supabase, blockId, { status: "completed", actual_minutes: plannedMinutes }, "manual");

  await markTodayActiveAndRecomputeStats(supabase, user.id, toDateOnly(block.starts_at));
}

// "그냥 집중하기"(스톱워치)로 미리 짜여있던 일정 없이 즉흥적으로 집중한 뒤, 끝나고 나서 과목·
// 과제를 골라 기록할 때 쓴다 — 기존 일정을 "완료 처리"하는 게 아니라 새 schedule_blocks 행을
// 처음부터 만든다(is_ai_placed: false — AI가 짠 게 아니라 사용자가 알아서 한 거라서).
export async function logAdHocStudyBlock(
  supabase: TypedClient,
  input: {
    title: string;
    courseId: string;
    assignmentId: string | null;
    startsAt: string;
    endsAt: string;
    actualMinutes: number;
  }
): Promise<{ id: string }> {
  if (input.actualMinutes < MIN_RECORDED_STUDY_MINUTES) throw new Error(TOO_SHORT_MESSAGE);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const row: ScheduleBlockInsert = {
    user_id: user.id,
    course_id: input.courseId,
    assignment_id: input.assignmentId,
    title: input.title,
    tone: "study",
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    is_ai_placed: false,
    status: "completed",
    actual_minutes: input.actualMinutes,
  };
  let { data, error } = await supabase
    .from("schedule_blocks")
    .insert({ ...row, completion_method: "adhoc" })
    .select("id")
    .single();
  if (error && isMissingCompletionMethodColumn(error.message)) {
    ({ data, error } = await supabase.from("schedule_blocks").insert(row).select("id").single());
  }

  if (error || !data) {
    throw new Error(error?.message ?? "집중 기록을 저장하지 못했어요.");
  }

  await markTodayActiveAndRecomputeStats(supabase, user.id);

  return data;
}

async function recomputeUserSchedulingStats(supabase: TypedClient, userId: string): Promise<void> {
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("starts_at, ends_at, actual_minutes")
    .eq("user_id", userId)
    .eq("tone", "study")
    .eq("status", "completed")
    .not("actual_minutes", "is", null);

  if (error) {
    throw new Error(error.message);
  }

  const samples: CompletedBlockSample[] = (data ?? [])
    .filter((row): row is typeof row & { actual_minutes: number } => row.actual_minutes !== null)
    .map((row) => ({
      estimatedMinutes: toMinutes(row.starts_at, row.ends_at),
      actualMinutes: row.actual_minutes,
      startsAt: row.starts_at,
    }));

  const stats = computeUserStats(samples);

  const { error: upsertError } = await supabase.rpc("upsert_user_scheduling_stats", {
    p_duration_correction_factor: stats.durationCorrectionFactor,
    p_best_completion_weekday: stats.bestCompletionWeekday,
    p_best_completion_hour: stats.bestCompletionHour,
    p_sample_size: stats.sampleSize,
  });

  if (upsertError) {
    throw new Error(upsertError.message);
  }
}

// 완료 화면(`/focus/complete`)에서 "오늘 집중 난이도"를 고를 때: 완료 처리는 이미 끝난 뒤라
// 별도로 그 값만 업데이트한다 (명세서 #23).
export async function updatePerceivedDifficulty(
  supabase: TypedClient,
  blockId: string,
  perceivedDifficulty: 1 | 2 | 3
): Promise<void> {
  const { error } = await supabase
    .from("schedule_blocks")
    .update({ perceived_difficulty: perceivedDifficulty })
    .eq("id", blockId);

  if (error) {
    throw new Error(error.message);
  }
}

// 집중 모드에서 "미완료로 종료"를 눌렀을 때: 블록만 미완료로 표시한다 (스트릭은 늘리지 않음).
export async function markScheduleBlockIncomplete(
  supabase: TypedClient,
  blockId: string,
  actualMinutes: number
): Promise<void> {
  await updateStudyResult(supabase, blockId, { status: "incomplete", actual_minutes: actualMinutes }, "focus");
}

// 캘린더에서 일정을 탭해 "시간 바꾸기"로 새 시간을 고르면 쓴다. 사용자가 직접 고른 시간이므로
// 더 이상 "AI가 고른 시간"이 아니게 되어 is_ai_placed/placement_reasons를 같이 지운다.
export async function moveScheduleBlock(
  supabase: TypedClient,
  blockId: string,
  next: { startsAt: string; endsAt: string }
): Promise<void> {
  // AI가 배치한 공부를 직접 옮겼으면 "추천을 고친 것"으로 기록한다(파일럿 AI 추천 수용률).
  const { data: before } = await supabase
    .from("schedule_blocks")
    .select("is_ai_placed, tone")
    .eq("id", blockId)
    .maybeSingle();

  const { error } = await supabase
    .from("schedule_blocks")
    .update({
      starts_at: next.startsAt,
      ends_at: next.endsAt,
      is_ai_placed: false,
      placement_reasons: null,
    })
    .eq("id", blockId);

  if (error) {
    throw new Error(error.message);
  }
  if (before?.is_ai_placed && before.tone === "study") {
    await logPilotEvent(supabase, "ai_block_moved", { blockId });
  }
}

// AI 재계산에서 제외할 일정을 사용자가 직접 고정한다.
export async function setScheduleBlockLocked(supabase: TypedClient, blockId: string, locked: boolean): Promise<void> {
  const { error } = await supabase.from("schedule_blocks").update({ is_locked: locked }).eq("id", blockId);
  if (error) throw new Error(error.message);
}

// 캘린더에서 일정을 탭해 "삭제"를 확정하면 쓴다.
// 가져온 캘린더 일정을 지우기 전에 원본 고유번호를 기억해 둔다 — 다음 동기화가 다시 가져오지 않게(0057).
async function rememberSkippedImportEvent(supabase: TypedClient, blockId: string): Promise<void> {
  const { data } = await supabase
    .from("schedule_blocks")
    .select("calendar_import_id, external_uid")
    .eq("id", blockId)
    .maybeSingle();
  if (!data?.calendar_import_id || !data.external_uid) return;
  const { error } = await supabase
    .from("calendar_import_skipped_events")
    .upsert(
      { calendar_import_id: data.calendar_import_id, external_uid: data.external_uid },
      { onConflict: "calendar_import_id,external_uid", ignoreDuplicates: true }
    );
  if (error) throw new Error(error.message);
}

export async function deleteScheduleBlockById(supabase: TypedClient, blockId: string): Promise<void> {
  await rememberSkippedImportEvent(supabase, blockId);
  // AI가 배치한 공부를 지웠으면 기록한다 — 행이 사라지므로 언제 만들어진 추천이었는지도 같이 남긴다.
  const { data: before } = await supabase
    .from("schedule_blocks")
    .select("is_ai_placed, tone, created_at")
    .eq("id", blockId)
    .maybeSingle();

  const { error } = await supabase.from("schedule_blocks").delete().eq("id", blockId);
  if (error) {
    throw new Error(error.message);
  }
  if (before?.is_ai_placed && before.tone === "study") {
    await logPilotEvent(supabase, "ai_block_deleted", { blockId, detail: { createdAt: before.created_at } });
  }
}

// 가져온(personal) 캘린더 일정에 "이건 이 과목 거야" 하고 과목만 붙여줄 때 쓴다. 과제로
// 등록하는 건 아니라서(assignment_id는 그대로 null) assignments 테이블은 안 건드리고
// schedule_blocks.course_id만 바꾼다 — courseId를 null로 주면 지정을 해제한다.
export async function updateScheduleBlockCourse(
  supabase: TypedClient,
  blockId: string,
  courseId: string | null
): Promise<void> {
  const { error } = await supabase.from("schedule_blocks").update({ course_id: courseId }).eq("id", blockId);
  if (error) {
    throw new Error(error.message);
  }
}

// 캘린더로 가져온 일정이 "이미 등록된 과제와 같은 거다"라고 사용자가 확인했을 때 쓴다.
// 그 과제가 이미 자기 몫의 일정(schedule_blocks)을 따로 갖고 있으면, 이 가져온 일정은 진짜
// 중복이니 그대로 지운다. 반대로 그 과제가 아직 아무 일정도 없으면(예: 과제만 먼저 등록해두고
// 캘린더 일정은 안 만든 경우) 지우는 대신 이 가져온 일정을 그 과제에 그대로 연결해서 캘린더에
// 남긴다 — 안 그러면 "맞아요"를 누르는 순간 그 과제가 캘린더에서 통째로 사라져버린다. 이렇게
// 연결될 때는 그 과제의 출처도 이 캘린더로 다시 맞춰준다("맞아요"로 확인한 순간부터는 이 캘린더가
// 그 과제를 대표하는 거라고 보고, 나중에 이 캘린더를 지우면 과제까지 같이 정리되게 한다).
export async function confirmCalendarImportDuplicate(supabase: TypedClient, blockId: string): Promise<void> {
  const { data: block, error: loadError } = await supabase
    .from("schedule_blocks")
    .select("possible_duplicate_of_assignment_id, calendar_import_id")
    .eq("id", blockId)
    .maybeSingle();
  if (loadError) {
    throw new Error(loadError.message);
  }

  const assignmentId = block?.possible_duplicate_of_assignment_id;
  if (assignmentId) {
    const { data: existingBlockForAssignment, error: existingBlockError } = await supabase
      .from("schedule_blocks")
      .select("id")
      .eq("assignment_id", assignmentId)
      .neq("id", blockId)
      .limit(1)
      .maybeSingle();
    if (existingBlockError) {
      throw new Error(existingBlockError.message);
    }

    if (!existingBlockForAssignment) {
      // 그 과제의 course_id도 같이 맞춰준다 — 안 그러면 [과목명] 표시가 안 붙는다.
      const { data: assignment, error: assignmentError } = await supabase
        .from("assignments")
        .select("course_id")
        .eq("id", assignmentId)
        .maybeSingle();
      if (assignmentError) {
        throw new Error(assignmentError.message);
      }

      if (block?.calendar_import_id) {
        const { error: adoptError } = await supabase
          .from("assignments")
          .update({ created_from_calendar_import_id: block.calendar_import_id })
          .eq("id", assignmentId);
        if (adoptError) {
          throw new Error(adoptError.message);
        }
      }

      const { error: linkError } = await supabase
        .from("schedule_blocks")
        // 공부로 바꾸지 않는다 — 과제로 등록된 가져온 일정은 마감 표시로만 남고 화면에서 숨는다(isRegisteredImportMarker).
        .update({
          assignment_id: assignmentId,
          course_id: assignment?.course_id ?? null,
          possible_duplicate_of_assignment_id: null,
        })
        .eq("id", blockId);
      if (linkError) {
        throw new Error(linkError.message);
      }
      return;
    }
  }

  // 과제와 연결 안 된 개인 일정만 지운다 — 이미 과제로 등록된 블록이 실수로라도 지워지지 않게 하는 안전장치.
  // 지운 일정은 다음 동기화 때 다시 가져오지 않는다(0057) — 안 그러면 다시 들어와 "같은 과제" 배너가 또 떴다.
  await rememberSkippedImportEvent(supabase, blockId);
  const { error } = await supabase
    .from("schedule_blocks")
    .delete()
    .eq("id", blockId)
    .eq("tone", "personal")
    .is("assignment_id", null);
  if (error) {
    throw new Error(error.message);
  }
}

// "아니에요, 둘 다 다른 일정이에요"라고 확인했을 때: 일정은 그대로 두고 중복 의심 표시만 지운다.
export async function dismissCalendarImportDuplicate(supabase: TypedClient, blockId: string): Promise<void> {
  const { error } = await supabase
    .from("schedule_blocks")
    .update({ possible_duplicate_of_assignment_id: null })
    .eq("id", blockId);
  if (error) {
    throw new Error(error.message);
  }
}

// 연결된 과제의 이름을 캘린더 일정 상세에서 바로 고쳤을 때, 캘린더에 보이는 일정 제목도
// 같이 바꿔서 둘이 따로 놀지 않게 한다.
export async function updateScheduleBlockTitle(
  supabase: TypedClient,
  blockId: string,
  title: string
): Promise<void> {
  const { error } = await supabase.from("schedule_blocks").update({ title }).eq("id", blockId);
  if (error) {
    throw new Error(error.message);
  }
}
