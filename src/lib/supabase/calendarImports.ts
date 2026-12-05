import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";
import { importedEventDeadline, type PendingAssignmentCandidate } from "@/lib/scheduling/syncCalendarImport";

type TypedClient = SupabaseClient<Database>;

export type CalendarImportSummary = {
  id: string;
  label: string;
  sourceUrl: string | null;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
};

// 설정 화면에 "동기화한 캘린더" 목록으로 보여주려고, 로그인한 사용자가 등록해둔 캘린더 가져오기를
// 전부 불러온다 (URL 구독형이든 파일 업로드든 다 포함, 최근 동기화한 순).
export async function loadCalendarImports(supabase: TypedClient): Promise<CalendarImportSummary[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("calendar_imports")
    .select("id, label, source_url, auto_sync_enabled, last_synced_at")
    .eq("user_id", user.id)
    .order("last_synced_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    label: row.label,
    sourceUrl: row.source_url,
    autoSyncEnabled: row.auto_sync_enabled,
    lastSyncedAt: row.last_synced_at,
  }));
}

// 목록에서 캘린더 이름(라벨)을 사용자가 알아보기 쉬운 이름으로 바꿀 때 쓴다 — 파일명이나
// "공개 URL 캘린더" 같은 기본값 대신 "KLMS", "팀플 캘린더" 처럼 직접 정할 수 있게 한다.
export async function renameCalendarImport(
  supabase: TypedClient,
  importId: string,
  label: string
): Promise<void> {
  const { error } = await supabase.from("calendar_imports").update({ label }).eq("id", importId);
  if (error) {
    throw new Error(error.message);
  }
}

// 설정 화면에서 더 이상 필요 없는 캘린더 가져오기를 지울 때 쓴다. schedule_blocks.calendar_import_id가
// on delete cascade라서, 이 캘린더로 가져왔던 일정들도 같이 지워진다.
export async function deleteCalendarImport(supabase: TypedClient, importId: string): Promise<void> {
  const { error } = await supabase.from("calendar_imports").delete().eq("id", importId);
  if (error) {
    throw new Error(error.message);
  }
}

// 가져오기를 지우면 그 캘린더 일정으로 "과제로 등록"한 과제도 함께 지워진다(created_from_calendar_import_id가
// on delete cascade, 0021). 지우기 전에 몇 개인지 알려주고, 남기기로 하면 연결만 끊어 과제를 살린다.
export async function countImportCreatedAssignments(supabase: TypedClient, importId: string): Promise<number> {
  const { count, error } = await supabase
    .from("assignments")
    .select("id", { count: "exact", head: true })
    .eq("created_from_calendar_import_id", importId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function keepImportCreatedAssignments(supabase: TypedClient, importId: string): Promise<void> {
  const { error } = await supabase
    .from("assignments")
    .update({ created_from_calendar_import_id: null })
    .eq("created_from_calendar_import_id", importId);
  if (error) throw new Error(error.message);
}

// "지난번에 지운 일정이에요. 다시 추가할까요?"에서 [추가] — 지운 기록(0057)을 지우고 캘린더에 다시 넣는다.
// 과목 분류·과제 등록 질문은 그다음 동기화가 평소처럼 한다(화면에서 이어서 동기화한다).
export async function restoreSkippedImportEvent(
  supabase: TypedClient,
  event: { importId: string; uid: string; title: string; startsAt: string; endsAt: string; category: string | null }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");

  const { error: unskipError } = await supabase
    .from("calendar_import_skipped_events")
    .delete()
    .eq("calendar_import_id", event.importId)
    .eq("external_uid", event.uid);
  if (unskipError) throw new Error(unskipError.message);

  const { error: insertError } = await supabase.from("schedule_blocks").insert({
    user_id: user.id,
    title: event.title,
    tone: "personal",
    starts_at: event.startsAt,
    ends_at: event.endsAt,
    is_ai_placed: false,
    calendar_import_id: event.importId,
    external_uid: event.uid,
    external_category: event.category,
    external_title: event.title,
    external_starts_at: event.startsAt,
    external_ends_at: event.endsAt,
  });
  if (insertError) throw new Error(insertError.message);
}

export async function setCalendarAutoSyncEnabled(
  supabase: TypedClient,
  importId: string,
  enabled: boolean
): Promise<void> {
  const { error } = await supabase
    .from("calendar_imports")
    .update({ auto_sync_enabled: enabled })
    .eq("id", importId);

  if (error) {
    throw new Error(error.message);
  }
}

// 가져온 일정 중 "과제로 등록할까요?" 후보 — 동기화할 때 묻는 기준(syncCalendarImport.ts의
// pendingAssignmentCandidates)과 같다: 과목은 알아냈고, 아직 과제와 연결 안 됐고, 기존 과제와 겹친다는
// 표시도 없는 것. 예전엔 "지금 동기화"를 누른 화면에서만 한 번 보여줘서 자동 동기화로 들어온 건 묻지
// 못했다 — 이제 설정 화면에 들어올 때마다 아직 안 지난 후보를 다시 보여준다. "아니에요"라고 답한 건 뺀다.
// 아침 요약(daily-summary)도 같은 기준으로 센다.
export async function loadPendingImportAssignmentOffers(supabase: TypedClient): Promise<PendingAssignmentCandidate[]> {
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("id, course_id, title, external_title, starts_at, ends_at")
    .not("calendar_import_id", "is", null)
    .not("course_id", "is", null)
    .is("assignment_id", null)
    .is("possible_duplicate_of_assignment_id", null)
    .is("assignment_offer_dismissed_at", null)
    .gte("ends_at", new Date().toISOString())
    .order("ends_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    blockId: row.id,
    courseId: row.course_id!,
    title: row.external_title ?? row.title,
    ...importedEventDeadline(row.starts_at, row.ends_at),
  }));
}

// "아니에요" — 과제로는 안 만들고 가져온 일정 그대로 둔다. 다시 묻지 않게 답한 시각을 남긴다.
export async function dismissImportAssignmentOffer(supabase: TypedClient, blockId: string): Promise<void> {
  const { error } = await supabase
    .from("schedule_blocks")
    .update({ assignment_offer_dismissed_at: new Date().toISOString() })
    .eq("id", blockId);
  if (error) throw new Error(error.message);
}

// 가져온 일정을 그 과목의 중간·기말고사로 등록한다 — 시험 날짜(시작 날짜, 한국 시간)를 과목에, 시험 시각(하루 종일이면 없음)을
// 시험 공부 계획 설정에 넣는다. 과제 마감과 달리 시험은 그 시간에 실제로 앉아 있어야 해서 일정은 캘린더에 그대로 두고,
// 과목만 붙이고 "과제로 등록할까요?" 후보에서 뺀다. 과목에 이미 다른 날짜가 있으면 바꾸지 않고 알려준다(overwrite로 바꾼다).
export type ImportExamKind = "midterm" | "final";

export async function registerImportedEventAsExam(
  supabase: TypedClient,
  input: { blockId: string; courseId: string; kind: ImportExamKind; overwrite?: boolean }
): Promise<{ status: "saved"; dateIso: string } | { status: "conflict"; dateIso: string; existingDate: string }> {
  const { data: block, error: blockError } = await supabase
    .from("schedule_blocks")
    .select("starts_at, ends_at")
    .eq("id", input.blockId)
    .single();
  if (blockError || !block) throw new Error(blockError?.message ?? "일정을 찾지 못했어요.");
  const startKst = new Date(Date.parse(block.starts_at) + 9 * 60 * 60 * 1000).toISOString();
  const dateIso = startKst.slice(0, 10);
  const isAllDay = Date.parse(block.ends_at) - Date.parse(block.starts_at) >= 24 * 60 * 60 * 1000;
  const examTime = isAllDay ? null : startKst.slice(11, 16);

  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select("midterm_date, final_date, exam_plan_settings")
    .eq("id", input.courseId)
    .single();
  if (courseError || !course) throw new Error(courseError?.message ?? "과목을 찾지 못했어요.");
  const existingDate = input.kind === "midterm" ? course.midterm_date : course.final_date;
  if (existingDate && existingDate !== dateIso && !input.overwrite) {
    return { status: "conflict", dateIso, existingDate };
  }

  const settings = { ...((course.exam_plan_settings ?? {}) as Record<string, Json>) };
  if (examTime) {
    const current = settings[input.kind];
    const kindSettings = current && typeof current === "object" && !Array.isArray(current) ? current : {};
    settings[input.kind] = { ...kindSettings, examTime };
  }
  const { error: updateError } = await supabase
    .from("courses")
    .update({
      ...(input.kind === "midterm" ? { midterm_date: dateIso } : { final_date: dateIso }),
      exam_plan_settings: settings,
    })
    .eq("id", input.courseId);
  if (updateError) throw new Error(updateError.message);

  const { error: linkError } = await supabase
    .from("schedule_blocks")
    .update({ course_id: input.courseId, assignment_offer_dismissed_at: new Date().toISOString() })
    .eq("id", input.blockId);
  if (linkError) throw new Error(linkError.message);
  return { status: "saved", dateIso };
}

// 일정 상세 화면용 — 이 가져온 일정이 그 과목의 중간·기말고사로 등록돼 있으면 그 종류. 같은 날 과제 마감 일정이 시험으로
// 잘못 보이지 않게, 날짜와 함께 시험 시각(있으면)도 일정 시작 시각과 같아야 한다.
export async function loadImportedEventExamKind(
  supabase: TypedClient,
  block: { courseId: string; startsAt: string }
): Promise<ImportExamKind | null> {
  const { data } = await supabase
    .from("courses")
    .select("midterm_date, final_date, exam_plan_settings")
    .eq("id", block.courseId)
    .maybeSingle();
  if (!data) return null;
  const startKst = new Date(Date.parse(block.startsAt) + 9 * 60 * 60 * 1000).toISOString();
  const settings = (data.exam_plan_settings ?? {}) as Record<string, { examTime?: string | null } | undefined>;
  for (const kind of ["midterm", "final"] as const) {
    const examDate = kind === "midterm" ? data.midterm_date : data.final_date;
    const examTime = settings[kind]?.examTime ?? null;
    if (examDate === startKst.slice(0, 10) && (!examTime || examTime === startKst.slice(11, 16))) return kind;
  }
  return null;
}
