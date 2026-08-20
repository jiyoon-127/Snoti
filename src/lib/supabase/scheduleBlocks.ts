import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { ClassMeeting } from "@/components/features/syllabus/course";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];
type ScheduleBlockRow = Database["public"]["Tables"]["schedule_blocks"]["Row"];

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

// 화면(WeekGrid/DayAgenda/TodaySchedule 등)이 그대로 쓸 수 있는 모양으로 정리한 일정 블록.
export type UiScheduleBlock = {
  id: string;
  startsAt: string;
  endsAt: string;
  tone: ScheduleBlockRow["tone"];
  title: string;
  courseName?: string;
  isAiPlaced: boolean;
  status: ScheduleBlockRow["status"];
  reasons?: { tag: string; description: string }[];
};

type ScheduleBlockWithCourseRow = Pick<
  ScheduleBlockRow,
  "id" | "starts_at" | "ends_at" | "tone" | "title" | "is_ai_placed" | "status" | "placement_reasons"
> & { courses: { name: string } | null };

function toUiScheduleBlock(row: ScheduleBlockWithCourseRow): UiScheduleBlock {
  return {
    id: row.id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    tone: row.tone,
    title: row.title,
    courseName: row.courses?.name ?? undefined,
    isAiPlaced: row.is_ai_placed,
    status: row.status,
    reasons:
      (row.placement_reasons as { tag: string; description: string }[] | null) ?? undefined,
  };
}

const SCHEDULE_BLOCK_WITH_COURSE_SELECT =
  "id, starts_at, ends_at, tone, title, is_ai_placed, status, placement_reasons, courses(name)";

// 화면에서 쓰는 범위 조회 — from~to(둘 다 KST 날짜) 사이에 시작하는 일정을 시간순으로 가져온다.
export async function loadScheduleBlocks(
  supabase: TypedClient,
  range: { from: string; to: string }
): Promise<UiScheduleBlock[]> {
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select(SCHEDULE_BLOCK_WITH_COURSE_SELECT)
    .gte("starts_at", toKstIso(range.from, "00:00"))
    .lte("starts_at", toKstIso(range.to, "23:59"))
    .order("starts_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map(toUiScheduleBlock);
}

// AI 배치 이유 화면(`/semester/schedule-preview/[blockId]`)에서 블록 하나만 조회할 때 쓴다.
export async function loadScheduleBlockById(
  supabase: TypedClient,
  id: string
): Promise<UiScheduleBlock | null> {
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select(SCHEDULE_BLOCK_WITH_COURSE_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? toUiScheduleBlock(data) : null;
}
