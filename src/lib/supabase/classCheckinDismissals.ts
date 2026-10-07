import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// 한 과목에서 "없었어요"를 이만큼 누르면, 그 과목은 체크인 카드를 아예 더는 안 띄운다.
const DISMISS_COUNT_TO_MUTE = 3;

export type ClassCheckinSuppression = {
  // "이 수업 회차는 이미 확인했다" — course_id와 그 회차가 끝난 시각(block.endsAt)을 합친 키.
  dismissedPairs: Set<string>;
  // "이 과목은 아예 카드 자체를 안 띄운다" — 계속 "없었어요"를 눌렀거나, 캘린더 동기화로
  // 이미 과제가 채워지고 있는 과목.
  mutedCourseIds: Set<string>;
};

export function checkinDismissalKey(courseId: string, classEndsAt: string): string {
  return `${courseId}|${classEndsAt}`;
}

// 수업 끝난 직후 "없었어요"를 누른 기록을 남긴다 — 같은 회차(course_id + 그 회차 끝난 시각)는
// 홈 화면을 나갔다 들어와도 다시 안 뜨게 하기 위함.
export async function dismissClassCheckin(
  supabase: TypedClient,
  input: { courseId: string; classEndsAt: string }
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase.from("class_checkin_dismissals").upsert(
    {
      user_id: user.id,
      course_id: input.courseId,
      class_ends_at: input.classEndsAt,
    },
    { onConflict: "user_id,course_id,class_ends_at" }
  );

  if (error) {
    throw new Error(error.message);
  }
}

// 홈 화면에서 "방금 끝난 수업" 체크인 카드를 고를 때, 이미 확인한 회차나 아예 카드를 안 띄워야
// 할 과목을 걸러내기 위한 정보를 한 번에 불러온다.
export async function loadClassCheckinSuppression(
  supabase: TypedClient,
  courseIds: string[]
): Promise<ClassCheckinSuppression> {
  if (courseIds.length === 0) {
    return { dismissedPairs: new Set(), mutedCourseIds: new Set() };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const [dismissalsResult, calendarAssignmentsResult] = await Promise.all([
    supabase
      .from("class_checkin_dismissals")
      .select("course_id, class_ends_at")
      .eq("user_id", user.id)
      .in("course_id", courseIds),
    supabase
      .from("assignments")
      .select("course_id")
      .in("course_id", courseIds)
      .not("created_from_calendar_import_id", "is", null),
  ]);

  if (dismissalsResult.error) {
    throw new Error(dismissalsResult.error.message);
  }
  if (calendarAssignmentsResult.error) {
    throw new Error(calendarAssignmentsResult.error.message);
  }

  const dismissals = dismissalsResult.data ?? [];

  const dismissedPairs = new Set(
    dismissals.map((row) => checkinDismissalKey(row.course_id, row.class_ends_at))
  );

  const dismissCountByCourse = new Map<string, number>();
  for (const row of dismissals) {
    dismissCountByCourse.set(row.course_id, (dismissCountByCourse.get(row.course_id) ?? 0) + 1);
  }

  const mutedCourseIds = new Set<string>();
  for (const [courseId, count] of dismissCountByCourse) {
    if (count >= DISMISS_COUNT_TO_MUTE) mutedCourseIds.add(courseId);
  }
  for (const row of calendarAssignmentsResult.data ?? []) {
    if (row.course_id) mutedCourseIds.add(row.course_id);
  }

  return { dismissedPairs, mutedCourseIds };
}
