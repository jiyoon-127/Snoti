import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { placeStudyBlocks, type PlacedBlock } from "@/lib/scheduling/placeStudyBlocks";
import { saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { loadProfile } from "@/lib/supabase/profile";
import { addDaysIso, addMinutesToIso, todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

// 이미 등록한 과제에 나중에 공부 시간을 잡는다 (과제 상세 → "공부 시간 잡기").
// 예전엔 공부 시간을 과제를 처음 등록할 때만 배치할 수 있어서, "배치 안 함"으로 등록했거나
// 강의계획서에서 들어온 과제는 시간을 잡을 방법이 없었다. 빠른 입력으로 다시 넣으면 같은 과제가
// 하나 더 생겨서, 여기서는 기존 과제에 그대로 연결(assignment_id)해 저장한다.

// quickTasks.ts와 같은 값 — 과목 평가 비율 대신 중간값, 하루 최대 배치량 3시간.
const DEFAULT_GRADE_WEIGHT = 50;
const DAILY_MAX_MINUTES = 180;
// 마감일이 없는 과제는 일주일 안에서 빈 시간을 찾는다.
const NO_DUE_DATE_DAYS_AHEAD = 7;

export type AssignmentForPlacement = {
  id: string;
  courseId: string;
  title: string;
  dueDate: string | null;
  dueTime: string | null;
};

export type AssignmentStudyBlock = { id: string; startsAt: string; endsAt: string; status: string };

async function requireUserId(supabase: TypedClient): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }
  return user.id;
}

// 이 과제에 이미 잡혀 있는 공부 일정 (시간순).
export async function loadAssignmentStudyBlocks(
  supabase: TypedClient,
  assignmentId: string
): Promise<AssignmentStudyBlock[]> {
  const { data, error } = await supabase
    .from("schedule_blocks")
    .select("id, starts_at, ends_at, status")
    .eq("assignment_id", assignmentId)
    .eq("tone", "study")
    .order("starts_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((block) => ({
    id: block.id,
    startsAt: block.starts_at,
    endsAt: block.ends_at,
    status: block.status,
  }));
}

// 과제를 완료했을 때 "같이 지울까요?"라고 물어볼 공부 — 아직 시작 전이고 안 한 것만.
// 이미 끝냈거나 지나간 공부는 리포트·스트릭 기록이라 남긴다.
export function upcomingUnstartedBlocks(blocks: AssignmentStudyBlock[], now: string): AssignmentStudyBlock[] {
  return blocks.filter((block) => block.status === "scheduled" && Date.parse(block.startsAt) > Date.parse(now));
}

// 과제 완료 후 사용자가 "지우기"를 고르면 남은 공부 일정을 지운다 — 안 지우면 끝낸 과제의 공부가
// 캘린더에 남고, 그 시간에 집중 시작 알림까지 와서 "무시"로 잘못 세진다.
export async function deleteUpcomingAssignmentStudyBlocks(supabase: TypedClient, assignmentId: string): Promise<void> {
  const { error } = await supabase
    .from("schedule_blocks")
    .delete()
    .eq("assignment_id", assignmentId)
    .eq("tone", "study")
    .eq("status", "scheduled")
    .gt("starts_at", new Date().toISOString());
  if (error) throw new Error(error.message);
}

// 빈 시간 어디에 들어갈지만 계산한다 (DB에 쓰지 않음). 다 못 넣으면 unplacedMinutes에 남은 시간이 온다.
export async function previewAssignmentPlacement(
  supabase: TypedClient,
  assignment: AssignmentForPlacement,
  minutes: number
): Promise<{ placed: PlacedBlock[]; unplacedMinutes: number }> {
  const today = todayDateOnly();
  if (assignment.dueDate && assignment.dueDate < today) {
    throw new Error("마감일이 이미 지났어요. 마감일을 먼저 고쳐주세요.");
  }

  const [semester, profile] = await Promise.all([loadSemester(supabase), loadProfile(supabase)]);
  if (!semester) {
    throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");
  }

  const { data: existingBlocks, error } = await supabase.from("schedule_blocks").select("starts_at, ends_at");
  if (error) throw new Error(error.message);

  const result = placeStudyBlocks({
    semester,
    fixedBlocks: (existingBlocks ?? []).map((block) => ({ startsAt: block.starts_at, endsAt: block.ends_at })),
    tasks: [
      {
        id: assignment.id,
        courseId: assignment.courseId,
        title: assignment.title,
        dueDate: assignment.dueDate ?? addDaysIso(today, NO_DUE_DATE_DAYS_AHEAD),
        // 마감 시각을 알면 그 전까지만 넣는다 (마감 당일 밤 제출이면 당일 낮도 쓸 수 있게).
        deadlineAt: assignment.dueDate
          ? `${assignment.dueDate}T${assignment.dueTime ?? "23:59"}:00+09:00`
          : undefined,
        gradeWeight: DEFAULT_GRADE_WEIGHT,
        estimatedMinutes: minutes,
      },
    ],
    dailyMaxMinutes: DAILY_MAX_MINUTES,
    sleep: profile?.sleep,
  });

  return {
    placed: result.placed,
    unplacedMinutes: result.unplaced.reduce((sum, task) => sum + task.remainingMinutes, 0),
  };
}

export async function confirmAssignmentPlacement(
  supabase: TypedClient,
  assignment: AssignmentForPlacement,
  placed: PlacedBlock[]
): Promise<void> {
  if (placed.length === 0) return;
  const userId = await requireUserId(supabase);
  await saveScheduleBlocks(
    supabase,
    placed.map((block) => ({
      user_id: userId,
      course_id: assignment.courseId,
      assignment_id: assignment.id,
      title: assignment.title,
      tone: "study",
      starts_at: block.startsAt,
      ends_at: block.endsAt,
      is_ai_placed: true,
      placement_reasons: block.reasons,
    }))
  );
}

// 사용자가 주간 시간표에서 직접 고른 시간으로 하나 잡는다.
export async function confirmAssignmentManual(
  supabase: TypedClient,
  assignment: AssignmentForPlacement,
  startsAt: string,
  minutes: number
): Promise<void> {
  const userId = await requireUserId(supabase);
  await saveScheduleBlocks(supabase, [
    {
      user_id: userId,
      course_id: assignment.courseId,
      assignment_id: assignment.id,
      title: assignment.title,
      tone: "study",
      starts_at: startsAt,
      ends_at: addMinutesToIso(startsAt, minutes),
      is_ai_placed: false,
    },
  ]);
}
