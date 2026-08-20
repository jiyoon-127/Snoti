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

// 홈 대시보드 "오늘의 시간"에서 쓰는 조회 함수 — 오늘 날짜(로컬 기준)의 일정만 가져온다.
export async function loadTodayScheduleBlocks(
  supabase: TypedClient,
  todayIso: string
): Promise<ScheduleBlockRow[]> {
  const dayStart = toKstIso(todayIso, "00:00");
  const dayEnd = toKstIso(todayIso, "23:59");

  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("*")
    .gte("starts_at", dayStart)
    .lte("starts_at", dayEnd)
    .order("starts_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return data ?? [];
}
