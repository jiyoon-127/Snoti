import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { Course, ClassMeeting } from "@/components/features/syllabus/course";
import type { GradeWeights } from "@/components/features/syllabus/GradeWeightsField";
import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";

type TypedClient = SupabaseClient<Database>;

export type SavedCourseSummary = {
  id: string;
  name: string;
  examCount: number;
  assignmentCount: number;
};

export type CourseDetail = {
  id: string;
  name: string;
  professor: string | null;
  midtermDateIso: string | null;
  finalDateIso: string | null;
  weights: GradeWeights;
  weightsNeedsReview: boolean;
  meetings: ClassMeeting[];
  assignments: AssignmentInput[];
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
          due_time: assignment.dueTime,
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

// 과목 상세/수정 화면에서 쓰는 전체 정보 — 과목 본체 + 수업 시간 + 과제 목록을 한 번에 불러온다.
export async function loadCourseDetail(
  supabase: TypedClient,
  courseId: string
): Promise<CourseDetail | null> {
  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select(
      "id, name, professor, midterm_date, final_date, grade_weight_midterm, grade_weight_final, grade_weight_assignment, grade_weight_other, weights_needs_review"
    )
    .eq("id", courseId)
    .maybeSingle();

  if (courseError) {
    throw new Error(courseError.message);
  }
  if (!course) return null;

  const [{ data: meetingRows, error: meetingsError }, { data: assignmentRows, error: assignmentsError }] =
    await Promise.all([
      supabase
        .from("course_meetings")
        .select("weekday, start_time, end_time")
        .eq("course_id", courseId)
        .order("weekday", { ascending: true }),
      supabase
        .from("assignments")
        .select("id, title, due_date, due_time")
        .eq("course_id", courseId)
        .order("due_date", { ascending: true }),
    ]);

  if (meetingsError) throw new Error(meetingsError.message);
  if (assignmentsError) throw new Error(assignmentsError.message);

  return {
    id: course.id,
    name: course.name,
    professor: course.professor,
    midtermDateIso: course.midterm_date,
    finalDateIso: course.final_date,
    weights: {
      midterm: course.grade_weight_midterm,
      final: course.grade_weight_final,
      assignment: course.grade_weight_assignment,
      other: course.grade_weight_other,
    },
    weightsNeedsReview: course.weights_needs_review,
    meetings: (meetingRows ?? []).map((row) => ({
      weekday: row.weekday,
      startTime: row.start_time.slice(0, 5),
      endTime: row.end_time.slice(0, 5),
    })),
    assignments: (assignmentRows ?? []).map((row) => ({
      title: row.title,
      dueDate: row.due_date,
      dueTime: row.due_time?.slice(0, 5) ?? null,
    })),
  };
}

// 과목 상세 화면에서 이름·교수·시험 날짜·평가 비율을 고칠 때 쓴다 — 넘긴 필드만 갱신한다.
export async function updateCourseFields(
  supabase: TypedClient,
  courseId: string,
  patch: {
    name?: string;
    midtermDateIso?: string | null;
    finalDateIso?: string | null;
    weights?: GradeWeights;
  }
): Promise<void> {
  const update: Database["public"]["Tables"]["courses"]["Update"] = {};
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.midtermDateIso !== undefined) update.midterm_date = patch.midtermDateIso;
  if (patch.finalDateIso !== undefined) update.final_date = patch.finalDateIso;
  if (patch.weights !== undefined) {
    update.grade_weight_midterm = patch.weights.midterm;
    update.grade_weight_final = patch.weights.final;
    update.grade_weight_assignment = patch.weights.assignment;
    update.grade_weight_other = patch.weights.other;
  }

  const { error } = await supabase.from("courses").update(update).eq("id", courseId);
  if (error) {
    throw new Error(error.message);
  }
}

// course_meetings에는 update 정책이 없어(insert/delete만) 통째로 지우고 다시 넣는 방식으로 바꾼다.
export async function replaceCourseMeetings(
  supabase: TypedClient,
  courseId: string,
  meetings: ClassMeeting[]
): Promise<void> {
  const { error: deleteError } = await supabase
    .from("course_meetings")
    .delete()
    .eq("course_id", courseId);
  if (deleteError) {
    throw new Error(deleteError.message);
  }

  if (meetings.length === 0) return;

  const { error: insertError } = await supabase.from("course_meetings").insert(
    meetings.map((meeting) => ({
      course_id: courseId,
      weekday: meeting.weekday,
      start_time: meeting.startTime,
      end_time: meeting.endTime,
    }))
  );
  if (insertError) {
    throw new Error(insertError.message);
  }
}

// assignments에도 update 정책이 없어(insert/delete만) 통째로 지우고 다시 넣는 방식으로 바꾼다.
export async function replaceCourseAssignments(
  supabase: TypedClient,
  courseId: string,
  assignments: AssignmentInput[]
): Promise<void> {
  const { error: deleteError } = await supabase.from("assignments").delete().eq("course_id", courseId);
  if (deleteError) {
    throw new Error(deleteError.message);
  }

  if (assignments.length === 0) return;

  const { error: insertError } = await supabase.from("assignments").insert(
    assignments.map((assignment) => ({
      course_id: courseId,
      title: assignment.title,
      due_date: assignment.dueDate,
      due_time: assignment.dueTime,
    }))
  );
  if (insertError) {
    throw new Error(insertError.message);
  }
}

// 과목을 삭제한다 — assignments/course_meetings는 DB에서 cascade로 같이 삭제되고,
// 이미 배치된 schedule_blocks는 (on delete set null이라) course_id만 비워진 채 남는다.
export async function deleteCourse(supabase: TypedClient, courseId: string): Promise<void> {
  const { error } = await supabase.from("courses").delete().eq("id", courseId);
  if (error) {
    throw new Error(error.message);
  }
}
