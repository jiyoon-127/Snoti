import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { IcsEvent } from "@/lib/scheduling/ics";
import { todayDateOnly, toDateOnly } from "@/lib/scheduling/format";
import { isImportedAllDayEvent } from "@/lib/scheduling/placeStudyBlocks";

type TypedClient = SupabaseClient<Database>;

// .ics 내보내기(export.ics)와 구글 캘린더 구독 주소(feed)가 함께 쓰는 "내보낼 일정 목록".
// 시간 처리: 시각이 있는 건 정확한 시각(UTC)으로, 날짜만 있는 것(날짜만 있는 과제 마감·시험·가져온 하루 종일
// 일정)은 하루 종일 형식으로 내보낸다.
// 과거 데이터까지 다 내보낼 필요는 없어서, 오늘 기준 -7일 ~ +90일만 내보낸다.
const RANGE_DAYS_BEFORE = 7;
const RANGE_DAYS_AFTER = 90;
// quick_tasks는 시작/종료 시각이 없고 마감 시각(due_at)만 있어서, 캘린더에 보이도록 짧은 이벤트로 만든다.
const QUICK_TASK_EVENT_MINUTES = 30;

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addMinutesIso(iso: string, minutes: number): string {
  const date = new Date(iso);
  date.setUTCMinutes(date.getUTCMinutes() + minutes);
  return date.toISOString();
}

// 과제 마감 — 마감 시각이 있으면 그 시각의 0분짜리 일정, 날짜만 있으면 그날 하루 종일.
export function assignmentDeadlineEvent(assignment: {
  id: string;
  title: string;
  courseName: string;
  dueDate: string;
  dueTime: string | null;
}): IcsEvent {
  const summary = `[마감] ${assignment.courseName} ${assignment.title}`;
  if (!assignment.dueTime) {
    return {
      uid: `assignment-${assignment.id}@snoti.app`,
      dtstart: assignment.dueDate,
      dtend: addDaysIso(assignment.dueDate, 1),
      summary,
      allDay: true,
    };
  }
  const dueAt = `${assignment.dueDate}T${assignment.dueTime.slice(0, 5)}:00+09:00`;
  return { uid: `assignment-${assignment.id}@snoti.app`, dtstart: dueAt, dtend: dueAt, summary };
}

// 시험 — 시각은 따로 저장하지 않아서 그날 하루 종일.
export function examEvent(exam: { courseId: string; courseName: string; kind: "midterm" | "final"; date: string }): IcsEvent {
  return {
    uid: `exam-${exam.courseId}-${exam.kind}@snoti.app`,
    dtstart: exam.date,
    dtend: addDaysIso(exam.date, 1),
    summary: `[시험] ${exam.courseName} ${exam.kind === "midterm" ? "중간고사" : "기말고사"}`,
    allDay: true,
  };
}

// 가져온 하루 종일 일정(한국 시간 0시~다음 날 0시로 저장, ics.ts)은 하루 종일 형식으로 되돌려 내보낸다.
function blockEvent(block: { id: string; title: string; starts_at: string; ends_at: string; calendar_import_id: string | null }): IcsEvent {
  if (isImportedAllDayEvent(block)) {
    const startDate = toDateOnly(block.starts_at);
    const endDate = toDateOnly(block.ends_at);
    return {
      uid: `${block.id}@snoti.app`,
      dtstart: startDate,
      dtend: endDate > startDate ? endDate : addDaysIso(startDate, 1),
      summary: block.title,
      allDay: true,
    };
  }
  return { uid: `${block.id}@snoti.app`, dtstart: block.starts_at, dtend: block.ends_at, summary: block.title };
}

// includeImported가 false면 다른 캘린더(KLMS·구글 등)에서 가져온 일정은 뺀다 — 구독하는 쪽 캘린더에
// 이미 있는 일정이 두 번 보이지 않게.
// 과제 마감·시험 날짜도 함께 내보낸다(예전엔 일정만 나가서 구글 캘린더에서 마감을 볼 수 없었다). 과제와 연결된
// 마감 표시용 일정(가져온 마감, 0분짜리 마감)은 과제 마감으로 이미 나가므로 뺀다.
export async function loadCalendarExportEvents(
  supabase: TypedClient,
  userId: string,
  options: { includeImported: boolean }
): Promise<IcsEvent[]> {
  const today = todayDateOnly();
  const rangeStartDate = addDaysIso(today, -RANGE_DAYS_BEFORE);
  const rangeEndDate = addDaysIso(today, RANGE_DAYS_AFTER);
  const rangeStart = `${rangeStartDate}T00:00:00+09:00`;
  const rangeEnd = `${rangeEndDate}T23:59:59+09:00`;

  let blocksQuery = supabase
    .from("schedule_blocks")
    .select("id, title, starts_at, ends_at, calendar_import_id, assignment_id")
    .eq("user_id", userId)
    .gte("starts_at", rangeStart)
    .lte("starts_at", rangeEnd);
  if (!options.includeImported) blocksQuery = blocksQuery.is("calendar_import_id", null);

  const [blocksResult, quickTasksResult, assignmentsResult, coursesResult] = await Promise.all([
    blocksQuery,
    supabase
      .from("quick_tasks")
      .select("id, title, due_at")
      .eq("user_id", userId)
      .not("due_at", "is", null)
      .gte("due_at", rangeStart)
      .lte("due_at", rangeEnd),
    supabase
      .from("assignments")
      .select("id, title, due_date, due_time, courses!inner(user_id, name)")
      .eq("courses.user_id", userId)
      .gte("due_date", rangeStartDate)
      .lte("due_date", rangeEndDate),
    supabase.from("courses").select("id, name, midterm_date, final_date").eq("user_id", userId),
  ]);
  for (const result of [blocksResult, quickTasksResult, assignmentsResult, coursesResult]) {
    if (result.error) throw new Error(result.error.message);
  }

  const isDeadlineMarker = (block: { starts_at: string; ends_at: string; calendar_import_id: string | null; assignment_id: string | null }) =>
    block.assignment_id !== null &&
    (block.calendar_import_id !== null || Date.parse(block.starts_at) === Date.parse(block.ends_at));

  const inRange = (date: string | null): date is string => date !== null && date >= rangeStartDate && date <= rangeEndDate;

  return [
    ...(blocksResult.data ?? []).filter((block) => !isDeadlineMarker(block)).map(blockEvent),
    ...(quickTasksResult.data ?? [])
      .filter((task): task is typeof task & { due_at: string } => task.due_at !== null)
      .map((task): IcsEvent => ({
        uid: `quick-${task.id}@snoti.app`,
        dtstart: task.due_at,
        dtend: addMinutesIso(task.due_at, QUICK_TASK_EVENT_MINUTES),
        summary: `${task.title} (마감)`,
      })),
    ...(assignmentsResult.data ?? [])
      .filter((row): row is typeof row & { due_date: string } => row.due_date !== null)
      .map((row) =>
        assignmentDeadlineEvent({
          id: row.id,
          title: row.title,
          courseName: (row.courses as unknown as { name: string }).name,
          dueDate: row.due_date,
          dueTime: row.due_time,
        })
      ),
    ...(coursesResult.data ?? []).flatMap((course) => [
      ...(inRange(course.midterm_date)
        ? [examEvent({ courseId: course.id, courseName: course.name, kind: "midterm", date: course.midterm_date })]
        : []),
      ...(inRange(course.final_date)
        ? [examEvent({ courseId: course.id, courseName: course.name, kind: "final", date: course.final_date })]
        : []),
    ]),
  ];
}
