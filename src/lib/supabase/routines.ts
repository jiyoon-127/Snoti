import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { ClassMeeting } from "@/components/features/syllabus/course";

type TypedClient = SupabaseClient<Database>;

// 과외·동아리처럼 과목은 아니지만 매주 정해진 시간에 반복되는 일정 — courses/course_meetings와
// 거의 같은 구조를 쓰되, 시험·평가 비율·과제 같은 과목 전용 필드가 없는 가벼운 버전이다.

export type SavedRoutineSummary = {
  id: string;
  name: string;
  meetingCount: number;
};

export type RoutineDetail = {
  id: string;
  name: string;
  meetings: ClassMeeting[];
};

export async function loadRoutineSummaries(supabase: TypedClient): Promise<SavedRoutineSummary[]> {
  const { data, error } = await supabase
    .from("routines")
    .select("id, name, routine_meetings(count)")
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    meetingCount: row.routine_meetings?.[0]?.count ?? 0,
  }));
}

export async function loadRoutineDetail(
  supabase: TypedClient,
  routineId: string
): Promise<RoutineDetail | null> {
  const { data: routine, error: routineError } = await supabase
    .from("routines")
    .select("id, name")
    .eq("id", routineId)
    .maybeSingle();

  if (routineError) {
    throw new Error(routineError.message);
  }
  if (!routine) return null;

  const { data: meetingRows, error: meetingsError } = await supabase
    .from("routine_meetings")
    .select("weekday, start_time, end_time")
    .eq("routine_id", routineId)
    .order("weekday", { ascending: true });

  if (meetingsError) {
    throw new Error(meetingsError.message);
  }

  return {
    id: routine.id,
    name: routine.name,
    meetings: (meetingRows ?? []).map((row) => ({
      weekday: row.weekday,
      startTime: row.start_time.slice(0, 5),
      endTime: row.end_time.slice(0, 5),
    })),
  };
}

export async function createRoutine(
  supabase: TypedClient,
  input: { name: string; meetings: ClassMeeting[] }
): Promise<{ id: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: inserted, error } = await supabase
    .from("routines")
    .insert({ user_id: user.id, name: input.name })
    .select("id")
    .single();

  if (error || !inserted) {
    throw new Error(error?.message ?? "정기 일정을 만들지 못했어요.");
  }

  if (input.meetings.length > 0) {
    const { error: meetingsError } = await supabase.from("routine_meetings").insert(
      input.meetings.map((meeting) => ({
        routine_id: inserted.id,
        weekday: meeting.weekday,
        start_time: meeting.startTime,
        end_time: meeting.endTime,
      }))
    );
    if (meetingsError) {
      throw new Error(meetingsError.message);
    }
  }

  return { id: inserted.id };
}

export async function updateRoutineName(
  supabase: TypedClient,
  routineId: string,
  name: string
): Promise<void> {
  const { error } = await supabase.from("routines").update({ name }).eq("id", routineId);
  if (error) {
    throw new Error(error.message);
  }
}

// routine_meetings에는 update 정책이 없어(insert/delete만, course_meetings와 동일한 이유) 통째로
// 지우고 다시 넣는 방식으로 바꾼다.
export async function replaceRoutineMeetings(
  supabase: TypedClient,
  routineId: string,
  meetings: ClassMeeting[]
): Promise<void> {
  const { error: deleteError } = await supabase
    .from("routine_meetings")
    .delete()
    .eq("routine_id", routineId);
  if (deleteError) {
    throw new Error(deleteError.message);
  }

  if (meetings.length === 0) return;

  const { error: insertError } = await supabase.from("routine_meetings").insert(
    meetings.map((meeting) => ({
      routine_id: routineId,
      weekday: meeting.weekday,
      start_time: meeting.startTime,
      end_time: meeting.endTime,
    }))
  );
  if (insertError) {
    throw new Error(insertError.message);
  }
}

// 블록 삭제와 원본 삭제를 원자적으로 수행하고, 날짜별 복원과 같은 잠금 순서를 사용한다.
// routine_meetings와 예외는 원본 삭제 시 FK CASCADE로 정리한다.
export async function deleteRoutine(supabase: TypedClient, routineId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_routine_recurring_schedule", { p_routine_id: routineId });
  if (error) {
    throw new Error(error.message);
  }
}
