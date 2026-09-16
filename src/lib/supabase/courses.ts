import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { Course } from "@/components/features/syllabus/course";

type TypedClient = SupabaseClient<Database>;

export type SavedCourseSummary = {
  id: string;
  name: string;
  examCount: number;
  assignmentCount: number;
};

export type SavedCourse = {
  id: string;
  name: string;
  meetings: Course["meetings"];
};

// 검토 화면에서 확정한 과목들을 courses + assignments + course_meetings 테이블에 저장한다.
// proxy.ts가 익명 로그인을 이미 처리해두었으므로 여기서는 세션이 항상 있다고 가정한다.
// 반환값(방금 만들어진 과목의 실제 DB id)은 이어서 학기 수업 일정(schedule_blocks)을 만들 때 쓰인다.
export async function saveCourses(
  supabase: TypedClient,
  courses: Course[]
): Promise<SavedCourse[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const savedCourses: SavedCourse[] = [];

  for (const course of courses) {
    const { data: insertedCourse, error: courseError } = await supabase
      .from("courses")
      .insert({
        user_id: user.id,
        name: course.name,
        midterm_date: course.midtermDateIso,
        final_date: course.finalDateIso,
        grade_weight_midterm: course.weights.midterm,
        grade_weight_final: course.weights.final,
        grade_weight_assignment: course.weights.assignment,
        grade_weight_other: course.weights.other,
        weights_needs_review: course.weightsNeedsReview,
      })
      .select("id")
      .single();

    if (courseError || !insertedCourse) {
      throw new Error(courseError?.message ?? `${course.name} 저장에 실패했어요.`);
    }

    if (course.rawAssignments.length > 0) {
      const { error: assignmentsError } = await supabase.from("assignments").insert(
        course.rawAssignments.map((assignment) => ({
          course_id: insertedCourse.id,
          title: assignment.title,
          due_date: assignment.dueDate,
        }))
      );

      if (assignmentsError) {
        throw new Error(assignmentsError.message);
      }
    }

    if (course.meetings.length > 0) {
      const { error: meetingsError } = await supabase.from("course_meetings").insert(
        course.meetings.map((meeting) => ({
          course_id: insertedCourse.id,
          weekday: meeting.weekday,
          start_time: meeting.startTime,
          end_time: meeting.endTime,
        }))
      );

      if (meetingsError) {
        throw new Error(meetingsError.message);
      }
    }

    savedCourses.push({
      id: insertedCourse.id,
      name: course.name,
      meetings: course.meetings,
    });
  }

  return savedCourses;
}

// 학기 개요 등에서 저장된 과목 목록 + 시험/과제 개수를 불러온다.
export async function loadCourseSummaries(
  supabase: TypedClient
): Promise<SavedCourseSummary[]> {
  const { data, error } = await supabase
    .from("courses")
    .select("id, name, midterm_date, final_date, assignments(count)")
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    examCount: [row.midterm_date, row.final_date].filter(Boolean).length,
    assignmentCount: row.assignments?.[0]?.count ?? 0,
  }));
}
