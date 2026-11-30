import { readSchedulePages } from "@/lib/supabase/readSchedulePages";
import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./types";
import { loadSemester } from "./semesters";
import { loadProfile } from "./profile";
import { loadTodayCheckin } from "./checkins";
import { isImportedAllDayEvent, planExamStudyBlocks, type ExamStudyTask } from "@/lib/scheduling/placeStudyBlocks";
import { DEFAULT_EXAM_DAILY_MAX_MINUTES, DEFAULT_EXAM_SETTINGS, applyStudyFeedback, type ExamSettings, type StudyFeedback } from "@/lib/scheduling/examConfig";
import { MIDTERM_SUBSTITUTE_TITLE, FINAL_SUBSTITUTE_TITLE } from "@/lib/scheduling/examSubstitute";

const settingsSchema = z.object({
  importance: z.number().int().min(1).max(5).default(3),
  difficulty: z.number().int().min(1).max(5).default(3),
  progress: z.number().min(0).max(100).default(0),
  examTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null),
  sessionMinutes: z.union([z.literal(40), z.literal(50), z.literal(90)]).default(50),
});
const storedSettingsSchema = settingsSchema.extend({
  adjustment: z.number().min(0.75).max(1.35).default(1),
  initialMinutes: z.number().nonnegative().nullable().default(null),
  dateAdjustments: z.record(z.iso.date(), z.number().min(0.75).max(1.35)).default({}),
});
export const ExamInputSchema = settingsSchema.extend({
  courseId: z.string().uuid(), kind: z.enum(["midterm", "final"]),
  estimatedHours: z.number().positive().max(1000), scope: z.string().max(1000).nullable(),
});
export type ExamInput = z.infer<typeof ExamInputSchema>;
type Client = SupabaseClient<Database>;
export const EXAM_PLANNING_SETUP_MESSAGE = "시험 일정 자동 배치를 사용하려면 DB 업데이트가 필요해요. 관리자에게 시험 계획 기능 활성화를 요청해주세요.";

export async function loadExamPlanningData(supabase: Client, userId: string) {
  const [coursesResult, blocksResult, assignmentsResult, semester, profile, fatigue] = await Promise.all([
    supabase.from("courses").select("*").eq("user_id", userId).order("id"),
    readSchedulePages((from,to)=>supabase.from("schedule_blocks").select("*").eq("user_id", userId).order("id").range(from,to)),
    supabase.from("assignments").select("course_id,title"),
    loadSemester(supabase), loadProfile(supabase),
    loadTodayCheckin(supabase).then((checkin) => checkin?.fatigueScore ?? null).catch(() => null),
  ]);
  for (const result of [coursesResult, blocksResult, assignmentsResult]) if (result.error) throw new Error(result.error.message);
  if (!semester) throw new Error("먼저 학기 시작일과 종료일을 등록해주세요.");
  const courses = coursesResult.data ?? [];
  const blocks = blocksResult.data ?? [];
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const exams = courses.flatMap((course) => (["midterm", "final"] as const).flatMap((kind) => {
    const date = course[`${kind}_date`];
    const subTitle = kind === "midterm" ? MIDTERM_SUBSTITUTE_TITLE : FINAL_SUBSTITUTE_TITLE;
    if (!date || date < today || (assignmentsResult.data ?? []).some((a) => a.course_id === course.id && a.title === subTitle)) return [];
    const raw = course.exam_plan_settings as Record<string, Json>;
    const stored = storedSettingsSchema.safeParse(raw?.[kind] ?? {});
    const settings: ExamSettings = stored.success ? stored.data : { ...DEFAULT_EXAM_SETTINGS };
    return [{ courseId: course.id, courseName: course.name, kind, examDate: date,
      gradeWeightPercent: course[`grade_weight_${kind}`], estimatedHours: course[`${kind}_estimated_hours`],
      scope: course[`${kind}_scope`], ...settings }];
  }));
  const version = createHash("sha256").update(JSON.stringify({ courses, blocks, semester, profile, fatigue, assignments: assignmentsResult.data })).digest("hex");
  const planningReady = courses.every((course) => "exam_plan_settings" in course) &&
    blocks.every((block) => "exam_kind" in block && "is_locked" in block);
  return { courses, blocks, semester, profile, fatigue, exams, version, planningReady };
}

export function computeExamPlan(data: Awaited<ReturnType<typeof loadExamPlanningData>>, inputs: ExamInput[], feedback?: StudyFeedback, now = new Date().toISOString()) {
  if (!data.planningReady) throw new Error(EXAM_PLANNING_SETUP_MESSAGE);
  const today = new Date(Date.parse(now) + 9 * 3600000).toISOString().slice(0, 10);
  if (feedback?.date && (feedback.date < today || feedback.date > data.semester.endDate)) throw new Error("현재 학기의 오늘 이후 날짜를 지정해주세요.");
  const keys = new Set(inputs.map((e) => `${e.courseId}:${e.kind}`));
  if (keys.size !== inputs.length) throw new Error("같은 시험이 중복 입력됐어요.");
  if (!inputs.length) throw new Error("학습 계획을 만들 시험의 예상 시간을 입력해주세요.");
  if (feedback && !data.blocks.some((b) => b.exam_kind !== null)) throw new Error("먼저 초기 계획을 생성하고 시간표에 반영해주세요.");
  // 기존 미래 계획을 새 요청에서 빠뜨리면 고정 일정으로 남겨 보호한다.
  const tasks: ExamStudyTask[] = inputs.map((input) => {
    const stored = data.exams.find((e) => e.courseId === input.courseId && e.kind === input.kind);
    if (!stored) throw new Error("시험 정보가 변경됐어요. 새로고침해주세요.");
    let settings: ExamSettings = { ...storedSettingsSchema.parse(stored), ...settingsSchema.parse(input) };
    if (feedback && (!feedback.courseId || feedback.courseId === input.courseId)) settings = applyStudyFeedback(settings, feedback);
    return { id: `${input.courseId}:${input.kind}`, courseId: input.courseId,
      title: `${stored.courseName} ${input.kind === "midterm" ? "중간고사" : "기말고사"} 대비`, dueDate: stored.examDate,
      gradeWeight: stored.gradeWeightPercent, estimatedMinutes: Math.round(input.estimatedHours * 60), settings };
  });
  if (feedback?.courseId && !tasks.some((t) => t.courseId === feedback.courseId)) throw new Error("해당 과목의 예상 학습 시간을 먼저 입력해주세요.");
  if (feedback?.date && !tasks.some((t) => (!feedback.courseId || feedback.courseId === t.courseId) && t.dueDate >= feedback.date!)) throw new Error("시험이 끝난 날짜에는 공부를 배치할 수 없어요.");
  const result = planExamStudyBlocks({
    semester: data.semester, tasks, now, feedback,
    previousAdjustments: Object.fromEntries(data.exams.map((e) => [`${e.courseId}:${e.kind}`, feedback?.date ? e.dateAdjustments[feedback.date] ?? 1 : e.adjustment])),
    dailyMaxMinutes: data.profile?.preferredDailyMaxMinutes ?? DEFAULT_EXAM_DAILY_MAX_MINUTES,
    preferredWindows: data.profile?.preferredWindows, todayFatigueScore: data.fatigue, sleep: data.profile?.sleep,
    existingBlocks: data.blocks.filter((b) => !isImportedAllDayEvent(b)).map((b) => {
      // 이전 버전의 시험 블록은 정확한 과목/제목이 일치할 때 학습량에만 포함한다.
      // exam_kind가 없는 기록은 자동으로 교체하지 않는다.
      const legacy = !b.exam_kind && b.tone === "study" && b.is_ai_placed && !b.assignment_id && !b.calendar_import_id && !b.routine_id
        ? tasks.find((t) => t.courseId === b.course_id && t.title === b.title) : undefined;
      return { id: b.id, taskId: b.course_id && b.exam_kind ? `${b.course_id}:${b.exam_kind}` : legacy?.id ?? null,
        startsAt: b.starts_at, endsAt: b.ends_at, tone: b.tone, status: b.status,
        isAiPlaced: b.is_ai_placed && !legacy, isLocked: b.is_locked, actualMinutes: b.actual_minutes };
    }),
  });
  const courseSettings = data.courses.filter((c) => tasks.some((t) => t.courseId === c.id)).map((course) => {
    const settings = { ...(course.exam_plan_settings as Record<string, Json>) };
    const update = { id: course.id, settings, midterm_scope: course.midterm_scope, final_scope: course.final_scope,
      midterm_estimated_hours: course.midterm_estimated_hours, final_estimated_hours: course.final_estimated_hours };
    for (const input of inputs.filter((e) => e.courseId === course.id)) {
      const id = `${course.id}:${input.kind}`;
      const task = tasks.find((t) => t.id === id)!;
      settings[input.kind] = { ...task.settings, initialMinutes: result.allocations.find((a) => a.taskId === id)!.initialMinutes };
      update[`${input.kind}_scope`] = input.scope;
      update[`${input.kind}_estimated_hours`] = input.estimatedHours;
    }
    return update;
  });
  return { result, courseSettings };
}

export async function saveExamPlan(supabase: Client, data: Awaited<ReturnType<typeof loadExamPlanningData>>, plan: ReturnType<typeof computeExamPlan>) {
  const { error } = await supabase.rpc("replace_exam_plan", {
    expected_blocks: data.blocks as unknown as Json, expected_courses: data.courses as unknown as Json,
    replace_ids: plan.result.replaceIds, course_settings: plan.courseSettings as unknown as Json,
    new_blocks: plan.result.placed.map((b) => ({ course_id: b.courseId, exam_kind: b.taskId.split(":")[1],
      title: b.title, starts_at: b.startsAt, ends_at: b.endsAt, placement_reasons: b.reasons })) as unknown as Json,
  });
  if (error) throw new Error(error.message);
}
