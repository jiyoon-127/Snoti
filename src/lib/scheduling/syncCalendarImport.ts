import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { IcsEvent } from "@/lib/scheduling/ics";
import { findDuplicateAssignmentId, type AssignmentCandidate } from "@/lib/scheduling/duplicateDetection";
import { toDateOnly } from "@/lib/scheduling/format";
import { matchCourseIdByName, matchCourseIdByAlias, extractTitleAliasToken } from "@/lib/scheduling/courseNameMatch";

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

// KLMS처럼 과목 코드(CATEGORIES)를 안 주는 캘린더(Google 등)는 코드 매핑으로는 과목을 절대
// 못 알아낸다 — "구글 캘린더에 적어둔 일정이 사실 과제 마감일이었다"는 피드백으로, 일정 제목에
// 과목명이 들어있으면(부분 일치 포함) 그걸로 과목을 추측하는 보조 수단을 추가했다. 퀵애드
// 음성/사진 인식의 과목 자동 매칭과 같은 로직(courseNameMatch.ts)을 그대로 재사용한다.
async function loadCourseNames(supabase: TypedClient, userId: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from("courses").select("id, name").eq("user_id", userId);
  if (error) {
    throw new Error(error.message);
  }
  return data ?? [];
}

// 제목 전체/부분 일치로도 못 찾은 경우를 위한 마지막 수단 — 사용자가 전에 "이 줄임말 = 이 과목"
// 이라고 직접 확인해준 것들(calendar_import_title_aliases)을 불러온다. 줄임말 → course_id.
async function loadTitleAliases(supabase: TypedClient, userId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("calendar_import_title_aliases")
    .select("alias, course_id")
    .eq("user_id", userId);
  if (error) {
    throw new Error(error.message);
  }
  return new Map((data ?? []).map((row) => [row.alias, row.course_id]));
}

export type PendingAssignmentCandidate = {
  blockId: string;
  courseId: string;
  title: string;
  dueDate: string;
  // 하루 종일 일정이면 마감 시각을 알 수 없어서, 등록할 때 사용자에게 묻는다.
  isAllDay: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// 가져온 일정을 과제로 등록할 때의 마감 날짜·하루 종일 여부. 하루 종일 일정은 끝이 "다음 날 0시"라
// 끝 날짜를 그대로 쓰면 하루 뒤로 밀렸다 — 끝 바로 전 순간의 날짜(여러 날짜리면 마지막 날)를 쓴다.
export function importedEventDeadline(startsAt: string, endsAt: string): { dueDate: string; isAllDay: boolean } {
  const isAllDay = Date.parse(endsAt) - Date.parse(startsAt) >= DAY_MS;
  return {
    dueDate: toDateOnly(isAllDay ? new Date(Date.parse(endsAt) - 1).toISOString() : endsAt),
    isAllDay,
  };
}

export type SyncResult = {
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  removedCount: number;
  // 과목 코드는 있는데 아직 어느 과목인지 모르는(매핑이 없는) 것들 — 코드별로 하나씩만,
  // 예시로 실제 이벤트 제목 하나를 같이 돌려줘서 설정 화면에서 "이거 무슨 과목이에요?"로 물어볼 수 있게 한다.
  unmappedCategories: { category: string; exampleTitle: string }[];
  // 과목 코드도 없고(또는 매핑이 안 됐고), 등록된 과목 이름으로도, 전에 배운 줄임말로도 못 찾은
  // 일정들 — 제목 맨 앞 단어를 "줄임말 후보"로 하나씩만 담아서, 설정 화면에서 "이거 무슨 과목이에요?"
  // 하고 물어볼 수 있게 한다. 한 번 고르면 calendar_import_title_aliases에 저장되어, 같은 줄임말이
  // 들어간 다음 일정부터는 자동으로 분류된다.
  unmappedTitleTokens: { token: string; exampleTitle: string }[];
  // 과목이 막 밝혀졌고(코드 매핑으로 자동 분류됐거나 기존 일정에 이미 과목이 있었고) 기존 과제와
  // 중복도 아닌 일정들 — 예전엔 이 조건이면 묻지도 않고 바로 과제로 등록했는데, "과목 물어보는
  // 것처럼 과제로 등록할지도 미리 물어보면 좋겠다"는 피드백으로 바로 등록하지 않고 여기 후보로만
  // 담아서, 설정 화면에서 사용자가 하나씩(또는 한 번에) 확인하고 등록하게 바꿨다.
  pendingAssignmentCandidates: PendingAssignmentCandidate[];
  // 사용자가 지운 적 있는 일정이 원본에 아직 있어서 다시 나온 것 — 캘린더에 바로 넣지 않고 "다시 추가할까요?"로
  // 먼저 묻는다(0057). 마감(끝)이 지난 것은 뺀다.
  skippedEvents: SkippedImportEvent[];
};

export type SkippedImportEvent = {
  importId: string;
  uid: string;
  title: string;
  startsAt: string;
  endsAt: string;
  category: string | null;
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

  // 사용자가 지운 가져온 일정(0057) — 다시 넣지 않고 "다시 추가할까요?"로 따로 묻는다.
  const { data: skippedRows, error: skippedError } = await supabase
    .from("calendar_import_skipped_events")
    .select("external_uid")
    .eq("calendar_import_id", importId);
  // 표가 아직 없으면(0057 실행 전) 예전처럼 다시 가져온다 — 동기화 자체가 깨지면 안 된다.
  const skippedUids = new Set(skippedError ? [] : (skippedRows ?? []).map((row) => row.external_uid));
  const skippedEvents: SkippedImportEvent[] = [];

  const seenUids = new Set<string>();
  const toInsert: ScheduleBlockInsert[] = [];
  let updatedCount = 0;

  // 새로 들어오는(= 이번이 처음 insert되는) 이벤트, 그리고 과목 코드가 붙은 이벤트에 대해서만
  // 중복 후보를 불러온다(과목이 막 밝혀진 기존 일정도 이번에 처음 중복/등록 여부를 판단해야 해서).
  // 이미 과목이 정해져 있던 기존 일정은 건드리지 않는다 — 사용자가 한 번 "다른 거예요"라고 확인해서
  // 지워둔 표시가 다음 동기화 때 다시 생기거나, 이미 등록한 과제가 중복으로 또 생기는 걸 막기 위함.
  const hasNewEvents = events.some((event) => !existingByUid.has(event.uid));
  const hasAnyCategory = events.some((event) => event.category);
  // "이번에 처음 분류해야 하는" 이벤트 — 신규거나, 기존 일정인데 아직 과목이 안 정해진 것.
  // 제목으로 과목을 추측하는 것도 이런 이벤트에만 의미가 있다(이미 과목이 정해진 일정은 안 건드림).
  const hasUnclassifiedEvents = events.some((event) => {
    const existing = existingByUid.get(event.uid);
    return !existing || !existing.course_id;
  });
  const assignmentCandidates =
    hasNewEvents || hasAnyCategory ? await loadAssignmentCandidates(supabase, userId) : [];

  // 과목 코드가 붙은 이벤트가 하나라도 있을 때만 매핑을 불러온다(불필요한 쿼리 방지).
  const courseMappings = hasAnyCategory ? await loadCourseMappings(supabase, userId) : new Map<string, string>();
  const courseNames = hasUnclassifiedEvents ? await loadCourseNames(supabase, userId) : [];
  const titleAliases = hasUnclassifiedEvents ? await loadTitleAliases(supabase, userId) : new Map<string, string>();

  const unmappedCategoryExamples = new Map<string, string>();
  const unmappedTitleTokenExamples = new Map<string, string>();
  const pendingAssignmentCandidates: PendingAssignmentCandidate[] = [];
  // 신규 삽입 이벤트 중 "과제로 등록할지 물어볼" 대상은, insert 전에는 아직 blockId가 없어서
  // uid로만 표시해뒀다가 insert 응답으로 받은 id와 uid를 맞춰 붙인다.
  const newBlockAssignmentOffers = new Map<string, Omit<PendingAssignmentCandidate, "blockId">>();
  // 마감이 지난 일정은 "과제로 등록할까요?"를 묻지 않는다(아래 offerAssignmentCourseId).
  const nowMs = Date.now();

  for (const event of events) {
    seenUids.add(event.uid);
    const existing = existingByUid.get(event.uid);
    if (!existing && skippedUids.has(event.uid)) {
      if (Date.parse(event.dtend) >= Date.now()) {
        skippedEvents.push({
          importId,
          uid: event.uid,
          title: event.summary,
          startsAt: event.dtstart,
          endsAt: event.dtend,
          category: event.category ?? null,
        });
      }
      continue;
    }
    const previousCourseId = existing?.course_id ?? null;
    const autoCourseId = event.category ? courseMappings.get(event.category) ?? null : null;
    // 과목 코드로 못 찾았으면(또는 애초에 코드가 없는 캘린더면) 제목에 과목명이 들어있는지로
    // 한 번 더 시도해본다 — Google 캘린더처럼 코드 체계가 없는 곳에서 가져온 일정도 과목을
    // 알아낼 수 있게.
    const titleMatchedCourseId =
      !previousCourseId && !autoCourseId ? matchCourseIdByName(event.summary, courseNames) : null;
    // 과목 이름 일치로도 못 찾았으면, 사용자가 전에 확인해준 줄임말("신시" → 신호및시스템 같은)로
    // 마지막으로 한 번 더 시도한다.
    const aliasMatchedCourseId =
      !previousCourseId && !autoCourseId && !titleMatchedCourseId
        ? matchCourseIdByAlias(event.summary, titleAliases)
        : null;
    const resolvedCourseId = previousCourseId ?? autoCourseId ?? titleMatchedCourseId ?? aliasMatchedCourseId;

    if (event.category && !autoCourseId && !previousCourseId && !titleMatchedCourseId && !aliasMatchedCourseId) {
      if (!unmappedCategoryExamples.has(event.category)) {
        unmappedCategoryExamples.set(event.category, event.summary);
      }
    } else if (
      !event.category &&
      !previousCourseId &&
      !titleMatchedCourseId &&
      !aliasMatchedCourseId
    ) {
      // 과목 코드 자체가 없는 캘린더(Google 등)에서 왔고, 이름 일치도 줄임말도 못 찾은 경우 —
      // 제목 맨 앞 단어를 "줄임말 후보"로 하나 뽑아서 물어볼 거리로 담아둔다.
      const token = extractTitleAliasToken(event.summary);
      if (token && !unmappedTitleTokenExamples.has(token)) {
        unmappedTitleTokenExamples.set(token, event.summary);
      }
    }

    // 과목이 "이번에 처음" 밝혀진 경우(신규 일정이거나, 기존 일정인데 방금 과목 코드가 매칭됨)에만
    // 중복 확인 + 과제 등록 제안을 시도한다. 이미 과제가 연결돼 있거나, 과목이 전에 이미 정해져
    // 있던(= 전에 한 번 처리를 마친) 일정은 건드리지 않는다.
    const alreadyHasAssignment = Boolean(existing?.assignment_id);
    const isFirstTimeClassified = !existing || !previousCourseId;

    let duplicateAssignmentId: string | null = null;
    let offerAssignmentCourseId: string | null = null;

    if (!alreadyHasAssignment && isFirstTimeClassified) {
      duplicateAssignmentId = findDuplicateAssignmentId(event, assignmentCandidates);
      // 중복도 아니고 과목도 알면 과제로 등록할 수 있는 후보다 — 예전엔 여기서 바로
      // insertAssignmentFromEvent를 불러 자동 등록했지만, "과목 물어보는 것처럼 미리 물어보면
      // 좋겠다"는 피드백으로 바로 등록하지 않고 후보로만 모아서 돌려준다(아래 pendingAssignmentCandidates).
      // 마감(일정 끝)이 이미 지난 일정은 묻지 않는다 — 나중에 다시 보여주는 목록(loadPendingImportAssignmentOffers)과
      // 같은 기준. 예전엔 동기화 직후에만 지난 7일 일정이 보였다가 화면을 다시 열면 사라졌다(2026-12-02, 과거는 나중에).
      if (!duplicateAssignmentId && resolvedCourseId && Date.parse(event.dtend) >= nowMs) {
        offerAssignmentCourseId = resolvedCourseId;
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
      const needsDuplicateFlag = Boolean(duplicateAssignmentId);

      if (sourceChanged || categoryChanged || courseChanged || needsDuplicateFlag) {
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
        if (duplicateAssignmentId) updatePayload.possible_duplicate_of_assignment_id = duplicateAssignmentId;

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
      if (offerAssignmentCourseId) {
        pendingAssignmentCandidates.push({
          blockId: existing.id,
          courseId: offerAssignmentCourseId,
          title: event.summary,
          ...importedEventDeadline(event.dtstart, event.dtend),
        });
      }
    } else {
      toInsert.push({
        user_id: userId,
        course_id: resolvedCourseId,
        title: event.summary,
        tone: "personal",
        starts_at: event.dtstart,
        ends_at: event.dtend,
        is_ai_placed: false,
        calendar_import_id: importId,
        external_uid: event.uid,
        external_category: event.category,
        external_title: event.summary,
        external_starts_at: event.dtstart,
        external_ends_at: event.dtend,
        possible_duplicate_of_assignment_id: duplicateAssignmentId,
      });
      if (offerAssignmentCourseId) {
        newBlockAssignmentOffers.set(event.uid, {
          courseId: offerAssignmentCourseId,
          title: event.summary,
          ...importedEventDeadline(event.dtstart, event.dtend),
        });
      }
    }
  }

  if (toInsert.length > 0) {
    const { data: insertedRows, error: insertBlocksError } = await supabase
      .from("schedule_blocks")
      .insert(toInsert)
      .select("id, external_uid");
    if (insertBlocksError) {
      throw new Error(insertBlocksError.message);
    }
    for (const row of insertedRows ?? []) {
      const offer = row.external_uid ? newBlockAssignmentOffers.get(row.external_uid) : undefined;
      if (offer) {
        pendingAssignmentCandidates.push({ blockId: row.id, ...offer });
      }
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
    unmappedTitleTokens: Array.from(unmappedTitleTokenExamples, ([token, exampleTitle]) => ({
      token,
      exampleTitle,
    })),
    pendingAssignmentCandidates,
    skippedEvents,
  };
}
