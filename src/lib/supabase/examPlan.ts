import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { placeStudyBlocks, type PlacedBlock } from "@/lib/scheduling/placeStudyBlocks";
import { saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadSemester } from "@/lib/supabase/semesters";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;
type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

export type ExamPlanKind = "midterm" | "final";

export type ExamPlanContext = {
  courseId: string;
  courseName: string;
  kind: ExamPlanKind;
  examLabel: "중간고사" | "기말고사";
  examDate: string | null;
  gradeWeightPercent: number;
  scope: string | null;
  estimatedHours: number | null;
};

// 재배치(rebalance.ts)와 같은 중간값 — 과목별 "하루 공부 상한"을 따로 안 받는 화면이라 동일하게 맞춘다.
const DAILY_MAX_MINUTES = 180;

export async function loadExamPlanContext(
  supabase: TypedClient,
  courseId: string,
  kind: ExamPlanKind
): Promise<ExamPlanContext | null> {
  const { data, error } = await supabase
    .from("courses")
    .select(
      "id, name, midterm_date, final_date, grade_weight_midterm, grade_weight_final, midterm_scope, midterm_estimated_hours, final_scope, final_estimated_hours"
    )
    .eq("id", courseId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) return null;

  if (kind === "midterm") {
    return {
      courseId: data.id,
      courseName: data.name,
      kind,
      examLabel: "중간고사",
      examDate: data.midterm_date,
      gradeWeightPercent: data.grade_weight_midterm,
      scope: data.midterm_scope,
      estimatedHours: data.midterm_estimated_hours,
    };
  }

  return {
    courseId: data.id,
    courseName: data.name,
    kind,
    examLabel: "기말고사",
    examDate: data.final_date,
    gradeWeightPercent: data.grade_weight_final,
    scope: data.final_scope,
    estimatedHours: data.final_estimated_hours,
  };
}

export async function updateExamPlanInputs(
  supabase: TypedClient,
  courseId: string,
  kind: ExamPlanKind,
  input: { scope: string | null; estimatedHours: number | null }
): Promise<void> {
  const patch =
    kind === "midterm"
      ? { midterm_scope: input.scope, midterm_estimated_hours: input.estimatedHours }
      : { final_scope: input.scope, final_estimated_hours: input.estimatedHours };

  const { error } = await supabase.from("courses").update(patch).eq("id", courseId);
  if (error) {
    throw new Error(error.message);
  }
}

export type ExamPlanPreview = {
  placed: PlacedBlock[];
  unplaced: boolean;
  dailyMinutes: number; // 10분 단위로 반올림한, "하루 권장 학습 시간"
  daysUntilExam: number;
};

// "시간표에 배치하기"를 누르기 전에, AI가 실제로 뭘 어디에 넣을지 미리 계산만 해본다(저장 안 함).
export async function previewExamPlan(
  supabase: TypedClient,
  input: {
    courseId: string;
    courseName: string;
    examLabel: "중간고사" | "기말고사";
    examDate: string;
    estimatedHours: number;
    gradeWeightPercent: number;
  }
): Promise<ExamPlanPreview> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const semester = await loadSemester(supabase);
  if (!semester) {
    throw new Error("먼저 학기 시작일/종료일을 등록해주세요.");
  }

  const { data: existingBlocks, error: blocksError } = await supabase
    .from("schedule_blocks")
    .select("starts_at, ends_at")
    .eq("user_id", user.id);
  if (blocksError) {
    throw new Error(blocksError.message);
  }

  const today = todayDateOnly();
  const daysUntilExam = Math.max(
    1,
    Math.round(
      (new Date(`${input.examDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
        (24 * 60 * 60 * 1000)
    )
  );
  const rawDailyMinutes = (input.estimatedHours * 60) / daysUntilExam;
  const dailyMinutes = Math.max(10, Math.round(rawDailyMinutes / 10) * 10);

  const result = placeStudyBlocks({
    semester,
    fixedBlocks: (existingBlocks ?? []).map((block) => ({
      startsAt: block.starts_at,
      endsAt: block.ends_at,
    })),
    tasks: [
      {
        id: `exam-plan-${input.courseId}`,
        courseId: input.courseId,
        title: `${input.courseName} ${input.examLabel} 대비`,
        dueDate: input.examDate,
        gradeWeight: input.gradeWeightPercent,
        estimatedMinutes: Math.round(input.estimatedHours * 60),
      },
    ],
    dailyMaxMinutes: DAILY_MAX_MINUTES,
  });

  return { placed: result.placed, unplaced: result.unplaced.length > 0, dailyMinutes, daysUntilExam };
}

// "시간표에 배치하기" — 미리 계산해둔 세션들을 실제로 저장한다.
export async function confirmExamPlan(
  supabase: TypedClient,
  input: { courseId: string; placed: PlacedBlock[] }
): Promise<void> {
  if (input.placed.length === 0) return;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const inserts: ScheduleBlockInsert[] = input.placed.map((block) => ({
    user_id: user.id,
    course_id: input.courseId,
    title: block.title,
    tone: "study",
    starts_at: block.startsAt,
    ends_at: block.endsAt,
    is_ai_placed: true,
    placement_reasons: block.reasons,
  }));

  await saveScheduleBlocks(supabase, inserts);
}
