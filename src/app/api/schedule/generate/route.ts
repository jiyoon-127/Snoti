import { readSchedulePages } from "@/lib/supabase/readSchedulePages";
import { refreshBeforePlanning } from "@/lib/google-calendar/sync";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isImportedAllDayEvent, placeStudyBlocks, type PlacementTask } from "@/lib/scheduling/placeStudyBlocks";
import { saveScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import { loadProfile } from "@/lib/supabase/profile";
import { loadTodayCheckin } from "@/lib/supabase/checkins";
import { loadCourseDifficulty, difficultyMinutesMultiplier } from "@/lib/supabase/courseDifficulty";
import { loadDurationCorrectionFactor } from "@/lib/supabase/durationCorrection";
import type { Database } from "@/lib/supabase/types";

export const runtime = "nodejs";

// 과제 하나에 필요한 학습 시간을 아직 사용자가 직접 입력하는 화면이 없어서 우선 고정값을 쓴다.
const DEFAULT_ASSIGNMENT_ESTIMATED_MINUTES = 90;
const DAILY_MAX_MINUTES = 180;

// 하루 학습량 상한 안전장치: 사용자가 설정에서 하루 최대 학습 시간을 3시간(DAILY_MAX_MINUTES)보다
// 길게 잡아도, 처음엔 하루 3시간을 넘게 배치하지 않는다 — 첫 배치부터 너무 빡빡하면 그대로 안 하게
// 되기 쉽다. 최근 완료율이 좋으면("잘 하고 있으면") 그제서야 사용자가 원래 설정한 값까지 풀어준다.
const RECENT_COMPLETION_WINDOW_DAYS = 14;
const GOOD_TRACK_RECORD_MIN_SAMPLES = 5;
const GOOD_TRACK_RECORD_COMPLETION_RATE = 0.7;

type ScheduleBlockInsert = Database["public"]["Tables"]["schedule_blocks"]["Insert"];

type GenerateBody = { dryRun?: boolean };

export async function POST(request: Request) {
  const supabase = await createClient();
  const body = (await request.json().catch(() => null)) as GenerateBody | null;
  const dryRun = body?.dryRun === true;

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
    await refreshBeforePlanning(user.id);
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

    const { data: existingBlocks, error: blocksError } = await readSchedulePages((from,to)=>supabase
      .from("schedule_blocks")
      .select("starts_at, ends_at, tone, assignment_id, calendar_import_id").order("id").range(from,to));

    if (blocksError) {
      return NextResponse.json({ error: blocksError.message }, { status: 500 });
    }

    const recentSince = new Date(Date.now() - RECENT_COMPLETION_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();

    // 완료 기록이 충분히(5건 이상) 쌓인 사용자만 보정 계수를 반영하고, 그 전까지는 1(보정 없음)이다.
    const [profile, todayCheckin, durationCorrectionFactor, courseDifficulty, recentResolvedBlocks] =
      await Promise.all([
        loadProfile(supabase),
        loadTodayCheckin(supabase).catch(() => null),
        loadDurationCorrectionFactor(supabase, user.id),
        loadCourseDifficulty(supabase),
        supabase
          .from("schedule_blocks")
          .select("status")
          .eq("user_id", user.id)
          .eq("tone", "study")
          .in("status", ["completed", "incomplete"])
          .gte("starts_at", recentSince)
          .then(({ data }) => data ?? []),
      ]);

    // 최근 2주간 완료/미완료가 갈린 학습 일정이 5건 이상이고, 그중 70% 이상을 완료했으면
    // "잘 하고 있다"고 보고 사용자가 설정한 하루 최대 학습 시간을 그대로 쓴다. 아니면(신규
    // 사용자 포함) 안전하게 하루 3시간(DAILY_MAX_MINUTES)까지만 배치한다.
    const recentCompletionRate =
      recentResolvedBlocks.length > 0
        ? recentResolvedBlocks.filter((block) => block.status === "completed").length /
          recentResolvedBlocks.length
        : 0;
    const hasGoodTrackRecord =
      recentResolvedBlocks.length >= GOOD_TRACK_RECORD_MIN_SAMPLES &&
      recentCompletionRate >= GOOD_TRACK_RECORD_COMPLETION_RATE;

    const requestedDailyMaxMinutes = profile?.preferredDailyMaxMinutes ?? DAILY_MAX_MINUTES;
    const effectiveDailyMaxMinutes = hasGoodTrackRecord
      ? requestedDailyMaxMinutes
      : Math.min(requestedDailyMaxMinutes, DAILY_MAX_MINUTES);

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
      fixedBlocks: (existingBlocks ?? []).filter((block) => !isImportedAllDayEvent(block)).map((block) => ({
        startsAt: block.starts_at,
        endsAt: block.ends_at,
        tone: block.tone,
      })),
      tasks,
      dailyMaxMinutes: effectiveDailyMaxMinutes,
      preferredWindows: profile?.preferredWindows,
      todayFatigueScore: todayCheckin?.fatigueScore ?? null,
      sleep: profile?.sleep,
    });

    // dryRun이면(자동 배치 결과 화면에서 "이대로 시작하기"를 누르기 전) 계산만 하고 저장은 안 한다
    // — 전엔 이 화면에 들어오기만 해도 바로 실제 캘린더에 꽂혀서, 뒤로 나가도 이미 배치가 끝나
    // 있었다. "이대로 시작하기"를 눌러야만(아래 /confirm 쪽에서) 비로소 저장되게 바꿨다.
    if (!dryRun && result.placed.length > 0) {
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
