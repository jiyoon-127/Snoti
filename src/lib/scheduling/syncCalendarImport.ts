import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { IcsEvent } from "@/lib/scheduling/ics";
import { findDuplicateAssignmentId, type AssignmentCandidate } from "@/lib/scheduling/duplicateDetection";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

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
    .select("id, external_uid, course_id")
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

  // 새로 들어오는(= 이번이 처음 insert되는) 이벤트에 대해서만 중복 후보를 찾는다. 이미 있던
  // 일정은 재동기화 때마다 다시 검사하면, 사용자가 한 번 "다른 거예요"라고 확인해서 지워둔
  // 표시가 다음 동기화 때 다시 생겨버리므로 건드리지 않는다.
  const hasNewEvents = events.some((event) => !existingByUid.has(event.uid));
  const assignmentCandidates = hasNewEvents ? await loadAssignmentCandidates(supabase, userId) : [];

  // 과목 코드가 붙은 이벤트가 하나라도 있을 때만 매핑을 불러온다(불필요한 쿼리 방지).
  const hasAnyCategory = events.some((event) => event.category);
  const courseMappings = hasAnyCategory ? await loadCourseMappings(supabase, userId) : new Map<string, string>();

  const unmappedCategoryExamples = new Map<string, string>();

  for (const event of events) {
    seenUids.add(event.uid);
    const existing = existingByUid.get(event.uid);
    const autoCourseId = event.category ? courseMappings.get(event.category) ?? null : null;

    if (event.category && !autoCourseId && !(existing?.course_id)) {
      if (!unmappedCategoryExamples.has(event.category)) {
        unmappedCategoryExamples.set(event.category, event.summary);
      }
    }

    if (existing) {
      // 이미 과목이 지정돼 있으면(자동이든 사용자가 직접 골랐든) 덮어쓰지 않는다 — 아직 비어있고
      // 마침 아는 코드면 그제서야 자동으로 채워준다.
      const nextCourseId = existing.course_id ?? autoCourseId;
      const { error: updateBlockError } = await supabase
        .from("schedule_blocks")
        .update({
          title: event.summary,
          starts_at: event.dtstart,
          ends_at: event.dtend,
          external_category: event.category,
          course_id: nextCourseId,
        })
        .eq("id", existing.id);

      if (updateBlockError) {
        throw new Error(updateBlockError.message);
      }
      updatedCount += 1;
    } else {
      toInsert.push({
        user_id: userId,
        course_id: autoCourseId,
        title: event.summary,
        tone: "personal",
        starts_at: event.dtstart,
        ends_at: event.dtend,
        is_ai_placed: false,
        calendar_import_id: importId,
        external_uid: event.uid,
        external_category: event.category,
        possible_duplicate_of_assignment_id: findDuplicateAssignmentId(event, assignmentCandidates),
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
