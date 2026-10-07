import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { IcsEvent } from "@/lib/scheduling/ics";
import { findDuplicateAssignmentId, type AssignmentCandidate } from "@/lib/scheduling/duplicateDetection";
import { toDateOnly } from "@/lib/scheduling/format";
import { defaultDueTime } from "@/lib/supabase/courses";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];
type ScheduleBlockUpdate = Database["public"]["Tables"]["schedule_blocks"]["Update"];

// 이 사용자의 과목에 걸린, 마감일 있는 과제 목록 — 새로 가져온 일정이 이 중 하나와 같은 건지
// 추측하는 데 쓴다. auto-sync(cron)는 관리자 권한 클라이언트를 쓰므로 RLS에 기대지 않고
// courses.user_id로 직접 걸러낸다.
async function loadAssignmentCandidates(
  supabase: TypedClient,
  userId: string
): Promise<AssignmentCandidate[]> {
  const { data: courseRows, error: coursesError } = await supabase
    .from("courses")
    .select("id")
    .eq("user_id", userId);
  if (coursesError) {
    throw new Error(coursesError.message);
  }

  const courseIds = (courseRows ?? []).map((row) => row.id);
  if (courseIds.length === 0) return [];

  const { data: assignmentRows, error: assignmentsError } = await supabase
    .from("assignments")
    .select("id, title, due_date")
    .in("course_id", courseIds)
    .not("due_date", "is", null);
  if (assignmentsError) {
    throw new Error(assignmentsError.message);
  }

  return (assignmentRows ?? [])
    .filter((row): row is typeof row & { due_date: string } => row.due_date !== null)
    .map((row) => ({ id: row.id, title: row.title, dueDate: row.due_date }));
}

// timestamptz 문자열끼리는 표기(소수점 자릿수, Z vs +00:00 등)가 달라도 같은 시각을 가리킬 수
// 있어서, 그냥 문자열 비교가 아니라 실제 시각이 같은지로 비교한다.
function sameInstant(a: string | null, b: string): boolean {
  if (!a) return false;
  return new Date(a).getTime() === new Date(b).getTime();
}

// KLMS 등 일부 캘린더가 이벤트에 붙여주는 과목 코드(CATEGORIES)를, 사용자가 전에 한 번 지정해둔
// 과목과 매칭한다 — 코드 → course_id. 사용자가 명시적으로 지정한 적 있는 코드만 자동 분류된다.
async function loadCourseMappings(supabase: TypedClient, userId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("calendar_import_course_mappings")
    .select("external_category, course_id")
    .eq("user_id", userId);
  if (error) {
    throw new Error(error.message);
  }
  return new Map((data ?? []).map((row) => [row.external_category, row.course_id]));
}

// 과목이 막 밝혀진(코드 매핑으로 자동 분류됐거나, 중복도 아닌) 가져온 일정을 바로 진짜 과제로
// 등록한다 — "과제로 등록하기"를 매번 수동으로 누르지 않아도 "다가오는 과제"에 바로 뜨게 하기 위함.
// created_from_calendar_import_id를 남겨둬서, 이 캘린더 가져오기를 나중에 지우면 이 과제도
// 같이 정리된다(수동으로 입력한 과제는 안 건드림).
async function insertAssignmentFromEvent(
  supabase: TypedClient,
  courseId: string,
  importId: string,
  event: IcsEvent
): Promise<string> {
  const dueDate = toDateOnly(event.dtend);
  const { data, error } = await supabase
    .from("assignments")
    .insert({
      course_id: courseId,
      title: event.summary,
      due_date: dueDate,
      due_time: defaultDueTime(dueDate, null),
      created_from_calendar_import_id: importId,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "과제를 만들지 못했어요.");
  }
  return data.id;
}

export type SyncResult = {
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  removedCount: number;
  // 과목 코드는 있는데 아직 어느 과목인지 모르는(매핑이 없는) 것들 — 코드별로 하나씩만,
  // 예시로 실제 이벤트 제목 하나를 같이 돌려줘서 설정 화면에서 "이거 무슨 과목이에요?"로 물어볼 수 있게 한다.
  unmappedCategories: { category: string; exampleTitle: string }[];
};

// calendar_imports 행 하나(importId)에 새로 파싱한 이벤트들을 반영한다: external_uid가 이미 있으면
// 갱신, 없으면 신규 삽입, 이번에 안 보이면(=원본에서 삭제됨) 삭제. 수동 동기화("지금 동기화" 버튼,
// /api/calendar/import)와 자동 정기 동기화(cron, /api/calendar/auto-sync)가 이 로직을 함께 쓴다.
export async function syncIcsEventsIntoScheduleBlocks(
  supabase: TypedClient,
  params: { userId: string; importId: string; events: IcsEvent[] }
): Promise<SyncResult> {
  const { userId, importId, events } = params;

  const { data: existingBlocks, error: existingBlocksError } = await supabase
    .from("schedule_blocks")
    .select(
      "id, external_uid, course_id, assignment_id, external_category, external_title, external_starts_at, external_ends_at"
    )
    .eq("user_id", userId)
    .eq("calendar_import_id", importId);

  if (existingBlocksError) {
    throw new Error(existingBlocksError.message);
  }

  const existingByUid = new Map(
    (existingBlocks ?? [])
      .filter((row): row is typeof row & { external_uid: string } => row.external_uid !== null)
      .map((row) => [row.external_uid, row])
  );

  const seenUids = new Set<string>();
  const toInsert: ScheduleBlockInsert[] = [];
  let updatedCount = 0;

  // 새로 들어오는(= 이번이 처음 insert되는) 이벤트, 그리고 과목 코드가 붙은 이벤트에 대해서만
  // 중복 후보를 불러온다(과목이 막 밝혀진 기존 일정도 이번에 처음 중복/등록 여부를 판단해야 해서).
  // 이미 과목이 정해져 있던 기존 일정은 건드리지 않는다 — 사용자가 한 번 "다른 거예요"라고 확인해서
  // 지워둔 표시가 다음 동기화 때 다시 생기거나, 이미 등록한 과제가 중복으로 또 생기는 걸 막기 위함.
  const hasNewEvents = events.some((event) => !existingByUid.has(event.uid));
  const hasAnyCategory = events.some((event) => event.category);
  const assignmentCandidates =
    hasNewEvents || hasAnyCategory ? await loadAssignmentCandidates(supabase, userId) : [];

  // 과목 코드가 붙은 이벤트가 하나라도 있을 때만 매핑을 불러온다(불필요한 쿼리 방지).
  const courseMappings = hasAnyCategory ? await loadCourseMappings(supabase, userId) : new Map<string, string>();

  const unmappedCategoryExamples = new Map<string, string>();

  for (const event of events) {
    seenUids.add(event.uid);
    const existing = existingByUid.get(event.uid);
    const previousCourseId = existing?.course_id ?? null;
    const autoCourseId = event.category ? courseMappings.get(event.category) ?? null : null;
    const resolvedCourseId = previousCourseId ?? autoCourseId;

    if (event.category && !autoCourseId && !previousCourseId) {
      if (!unmappedCategoryExamples.has(event.category)) {
        unmappedCategoryExamples.set(event.category, event.summary);
      }
    }

    // 과목이 "이번에 처음" 밝혀진 경우(신규 일정이거나, 기존 일정인데 방금 과목 코드가 매칭됨)에만
    // 중복 확인 + 자동 과제 등록을 시도한다. 이미 과제가 연결돼 있거나, 과목이 전에 이미 정해져
    // 있던(= 전에 한 번 처리를 마친) 일정은 건드리지 않는다.
    const alreadyHasAssignment = Boolean(existing?.assignment_id);
    const isFirstTimeClassified = !existing || !previousCourseId;

    let duplicateAssignmentId: string | null = null;
    let newAssignmentId: string | null = null;

    if (!alreadyHasAssignment && isFirstTimeClassified) {
      duplicateAssignmentId = findDuplicateAssignmentId(event, assignmentCandidates);
      if (!duplicateAssignmentId && resolvedCourseId) {
        // 중복도 아니고 과목도 알면, 사용자가 손대지 않아도 바로 진짜 과제로 등록한다.
        newAssignmentId = await insertAssignmentFromEvent(supabase, resolvedCourseId, importId, event);
      }
    }

    if (existing) {
      // "원본(외부 캘린더)에서 이 이벤트가 실제로 바뀌었는지"를, 지금 title/starts_at/ends_at이
      // 아니라 마지막으로 저장해둔 원본 스냅샷(external_*)과 비교한다 — 지금 값은 사용자가 이미
      // 과제로 연결하면서 제목을 바꿨거나 "시간 바꾸기"로 옮겼을 수도 있어서, 그걸 기준으로 비교하면
      // 사용자가 손 댄 적 없는데도 매번 "바뀌었다"고 오판해서 덮어쓰게 된다.
      const sourceChanged =
        existing.external_title !== event.summary ||
        !sameInstant(existing.external_starts_at, event.dtstart) ||
        !sameInstant(existing.external_ends_at, event.dtend);
      const categoryChanged = existing.external_category !== event.category;
      const courseChanged = existing.course_id !== resolvedCourseId;
      const needsAssignmentLink = Boolean(newAssignmentId || duplicateAssignmentId);

      if (sourceChanged || categoryChanged || courseChanged || needsAssignmentLink) {
        const updatePayload: ScheduleBlockUpdate = {};
        if (sourceChanged) {
          updatePayload.title = event.summary;
          updatePayload.starts_at = event.dtstart;
          updatePayload.ends_at = event.dtend;
          updatePayload.external_title = event.summary;
          updatePayload.external_starts_at = event.dtstart;
          updatePayload.external_ends_at = event.dtend;
        }
        if (categoryChanged) updatePayload.external_category = event.category;
        if (courseChanged) updatePayload.course_id = resolvedCourseId;
        if (newAssignmentId) {
          updatePayload.assignment_id = newAssignmentId;
          updatePayload.tone = "study";
        } else if (duplicateAssignmentId) {
          updatePayload.possible_duplicate_of_assignment_id = duplicateAssignmentId;
        }

        const { error: updateBlockError } = await supabase
          .from("schedule_blocks")
          .update(updatePayload)
          .eq("id", existing.id);

        if (updateBlockError) {
          throw new Error(updateBlockError.message);
        }
        updatedCount += 1;
      }
      // 아무것도 안 바뀌었으면(= 원본도 그대로, 과목/과제 연결도 그대로) 아예 쓰지 않고 넘어간다 —
      // 사용자가 직접 바꿔둔 제목/시간이 있어도 그대로 남는다.
    } else {
      toInsert.push({
        user_id: userId,
        course_id: resolvedCourseId,
        assignment_id: newAssignmentId,
        title: event.summary,
        tone: newAssignmentId ? "study" : "personal",
        starts_at: event.dtstart,
        ends_at: event.dtend,
        is_ai_placed: false,
        calendar_import_id: importId,
        external_uid: event.uid,
        external_category: event.category,
        external_title: event.summary,
        external_starts_at: event.dtstart,
        external_ends_at: event.dtend,
        possible_duplicate_of_assignment_id: newAssignmentId ? null : duplicateAssignmentId,
      });
    }
  }

  if (toInsert.length > 0) {
    const { error: insertBlocksError } = await supabase.from("schedule_blocks").insert(toInsert);
    if (insertBlocksError) {
      throw new Error(insertBlocksError.message);
    }
  }

  const staleIds = (existingBlocks ?? [])
    .filter((row) => row.external_uid && !seenUids.has(row.external_uid))
    .map((row) => row.id);

  if (staleIds.length > 0) {
    const { error: deleteError } = await supabase.from("schedule_blocks").delete().in("id", staleIds);
    if (deleteError) {
      throw new Error(deleteError.message);
    }
  }

  return {
    importedCount: events.length,
    createdCount: toInsert.length,
    updatedCount,
    removedCount: staleIds.length,
    unmappedCategories: Array.from(unmappedCategoryExamples, ([category, exampleTitle]) => ({
      category,
      exampleTitle,
    })),
  };
}
