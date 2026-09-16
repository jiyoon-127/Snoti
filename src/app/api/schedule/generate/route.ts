import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { placeStudyBlocks, type PlacementTask } from "@/lib/scheduling/placeStudyBlocks";
import { saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadProfile } from "@/lib/supabase/profile";
import { loadRecentAvgFatigue } from "@/lib/supabase/checkins";
import { loadCourseDifficulty, difficultyMinutesMultiplier } from "@/lib/supabase/courseDifficulty";
import type { Database } from "@/lib/supabase/types";

export const runtime = "nodejs";

// 과제 하나에 필요한 학습 시간을 아직 사용자가 직접 입력하는 화면이 없어서 우선 고정값을 쓴다.
const DEFAULT_ASSIGNMENT_ESTIMATED_MINUTES = 90;
const DAILY_MAX_MINUTES = 180;
// 완료 기록 기반 보정 계수(명세서 #12)는 데이터가 이 정도는 쌓여야 신뢰할 만하다고 보고 적용한다.
const MIN_SAMPLE_SIZE_FOR_CORRECTION = 5;

type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

export async function POST() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요." },
      { status: 401 }
    );
  }

  try {
    const { data: semester, error: semesterError } = await supabase
      .from("semesters")
      .select("start_date, end_date")
      .maybeSingle();

    if (semesterError) {
      return NextResponse.json({ error: semesterError.message }, { status: 500 });
    }
    if (!semester) {
      return NextResponse.json(
        { error: "먼저 학기 시작일/종료일을 등록해주세요." },
        { status: 400 }
      );
    }

    const { data: courses, error: coursesError } = await supabase
      .from("courses")
      .select("id, name, grade_weight_assignment, assignments(id, title, due_date)");

    if (coursesError) {
      return NextResponse.json({ error: coursesError.message }, { status: 500 });
    }

    const { data: existingBlocks, error: blocksError } = await supabase
      .from("schedule_blocks")
      .select("starts_at, ends_at, tone, assignment_id");

    if (blocksError) {
      return NextResponse.json({ error: blocksError.message }, { status: 500 });
    }

    const [profile, recentAvgFatigue, schedulingStats, courseDifficulty] = await Promise.all([
      loadProfile(supabase),
      loadRecentAvgFatigue(supabase),
      supabase
        .from("user_scheduling_stats")
        .select("duration_correction_factor, sample_size")
        .eq("user_id", user.id)
        .maybeSingle()
        .then(({ data }) => data),
      loadCourseDifficulty(supabase),
    ]);

    // 완료 기록이 충분히(5건 이상) 쌓인 사용자만 보정 계수를 반영하고, 그 전까지는 기존 로직 그대로 동작한다.
    const durationCorrectionFactor =
      schedulingStats && schedulingStats.sample_size >= MIN_SAMPLE_SIZE_FOR_CORRECTION
        ? Number(schedulingStats.duration_correction_factor)
        : 1;

    // 이 화면(배치 결과)에 다시 들어올 때마다 이 API가 재호출될 수 있어서,
    // 이미 study 블록이 배치된 과제는 또 배치하지 않도록 건너뛴다 (중복 생성 방지).
    const alreadyPlacedAssignmentIds = new Set(
      (existingBlocks ?? [])
        .filter((block) => block.tone === "study" && block.assignment_id)
        .map((block) => block.assignment_id as string)
    );

    // courses + assignments를 배치 로직이 이해하는 "task" 목록으로 변환한다.
    const tasks: PlacementTask[] = [];
    for (const course of courses ?? []) {
      for (const assignment of course.assignments ?? []) {
        if (!assignment.due_date) continue;
        if (alreadyPlacedAssignmentIds.has(assignment.id)) continue;
        const difficultyMultiplier = difficultyMinutesMultiplier(courseDifficulty.get(course.id));
        tasks.push({
          id: assignment.id,
          courseId: course.id,
          courseName: course.name,
          title: assignment.title,
          dueDate: assignment.due_date,
          gradeWeight: course.grade_weight_assignment,
          estimatedMinutes: Math.round(
            DEFAULT_ASSIGNMENT_ESTIMATED_MINUTES * durationCorrectionFactor * difficultyMultiplier
          ),
        });
      }
    }

    const result = placeStudyBlocks({
      semester: { startDate: semester.start_date, endDate: semester.end_date },
      fixedBlocks: (existingBlocks ?? []).map((block) => ({
        startsAt: block.starts_at,
        endsAt: block.ends_at,
      })),
      tasks,
      dailyMaxMinutes: profile?.preferredDailyMaxMinutes ?? DAILY_MAX_MINUTES,
      preferredWindows: profile?.preferredWindows,
      recentAvgFatigue,
    });

    if (result.placed.length > 0) {
      const inserts: ScheduleBlockInsert[] = result.placed.map((block) => ({
        user_id: user.id,
        course_id: block.courseId,
        assignment_id: block.taskId,
        title: block.title,
        tone: "study",
        starts_at: block.startsAt,
        ends_at: block.endsAt,
        is_ai_placed: true,
        placement_reasons: block.reasons,
      }));

      await saveScheduleBlocks(supabase, inserts);
    }

    return NextResponse.json({
      placed: result.placed,
      unplaced: result.unplaced,
      stats: result.stats,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "자동 배치 중 오류가 발생했어요." },
      { status: 500 }
    );
  }
}
