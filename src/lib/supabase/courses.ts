import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { loadCurrentSemesterId } from "@/lib/supabase/semesters";
import type { Course, ClassMeeting } from "@/components/features/syllabus/course";
import type { GradeWeights } from "@/components/features/syllabus/GradeWeightsField";
import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";

type TypedClient = SupabaseClient<Database>;

// 마감일은 정했는데 마감 "시각"은 따로 안 정했으면, 그 날 23:59(자정 직전)을 기본값으로 채운다.
// 마감일이 아예 없으면(null) 시각도 의미가 없으니 그대로 null. 과제가 DB에 저장되는 모든 경로
// (직접 입력, 검수 화면, 캘린더에서 즉석 등록/수정, 퀵애드)가 이 함수를 거쳐서 일관되게 동작한다.
export function defaultDueTime(dueDate: string | null, dueTime: string | null): string | null {
  if (!dueDate) return null;
  return dueTime ?? "23:59";
}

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

// 이름만 있는 과목을 만든다 — KLMS에서 가져온 과목 코드로 "새 과목 만들기"를 눌렀을 때(CalendarImportField).
// KLMS는 과목 코드만 주고 수업 시간·시험 날짜·평가 비율은 주지 않아서 비워 두고, 과목 화면에서 나중에 채운다.
export async function createNamedCourse(supabase: TypedClient, name: string): Promise<{ id: string; name: string }> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("과목 이름을 입력해주세요.");
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  // 새 과목은 현재 학기 과목으로 저장한다(0054). 학기를 아직 안 정했으면 비워 둔다(학기 미지정).
  const semesterId = await loadCurrentSemesterId(supabase);
  const { data, error } = await supabase
    .from("courses")
    .insert({ user_id: user.id, name: trimmed, semester_id: semesterId })
    .select("id, name")
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? "과목을 만들지 못했어요.");
  }
  return data;
}

// 강의계획서로 "기존 과목에 채우기"(/semester/review) — 그 과목에 이미 있는 과제(KLMS 등에서 들어온 것 포함)를
// 불러와 겹치는지 가린다(assignmentMatch.ts).
export async function loadCourseAssignmentsForMerge(
  supabase: TypedClient,
  courseId: string
): Promise<{ title: string; dueDate: string | null }[]> {
  const { data, error } = await supabase.from("assignments").select("title, due_date").eq("course_id", courseId);
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => ({ title: row.title, dueDate: row.due_date }));
}

// 강의계획서 내용으로 기존 과목을 채운다. 사용자 결정(2026-12-02): 과목 이름은 그대로 두고, 시험 날짜·평가 비율은
// 강의계획서 값으로, 수업 시간은 새 시간으로 바꾸고, 과제는 겹치지 않는 것(assignmentsToAdd)만 더한다.
// 캘린더의 매주 수업 일정은 부르는 쪽에서 regenerateClassBlocksForCourse로 다시 만든다.
export async function fillCourseFromSyllabus(
  supabase: TypedClient,
  params: { courseId: string; course: Course; assignmentsToAdd: AssignmentInput[] }
): Promise<void> {
  const { courseId, course } = params;
  const { error: courseError } = await supabase
    .from("courses")
    .update({
      midterm_date: course.midtermDateIso,
      final_date: course.finalDateIso,
      grade_weight_midterm: course.weights.midterm,
      grade_weight_final: course.weights.final,
      grade_weight_assignment: course.weights.assignment,
      grade_weight_other: course.weights.other,
      weights_needs_review: course.weightsNeedsReview,
    })
    .eq("id", courseId);
  if (courseError) {
    throw new Error(courseError.message);
  }

  await replaceCourseMeetings(supabase, courseId, course.meetings);

  const toAdd = params.assignmentsToAdd.filter((assignment) => !isBlankAssignment(assignment));
  if (toAdd.length > 0) {
    const { error: assignmentsError } = await supabase.from("assignments").insert(
      toAdd.map((assignment) => ({
        course_id: courseId,
        title: assignment.title,
        due_date: assignment.dueDate,
        due_time: defaultDueTime(assignment.dueDate, assignment.dueTime),
      }))
    );
    if (assignmentsError) {
      throw new Error(assignmentsError.message);
    }
  }
}

// 강의계획서 검토·직접 입력 화면은 과목을 먼저 저장하고 학기를 그다음에 저장(또는 "다음 학기 시작하기"로 새로 생성)해서,
// 학기를 저장한 직후에 방금 만든 과목들을 그 학기로 정한다(0054).
export async function setCoursesSemester(
  supabase: TypedClient,
  courseIds: string[],
  semesterId: string | null
): Promise<void> {
  if (courseIds.length === 0) return;
  const { error } = await supabase.from("courses").update({ semester_id: semesterId }).in("id", courseIds);
  if (error) {
    throw new Error(error.message);
  }
}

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

    const nonBlankRawAssignments = course.rawAssignments.filter((a) => !isBlankAssignment(a));
    if (nonBlankRawAssignments.length > 0) {
      const { error: assignmentsError } = await supabase.from("assignments").insert(
        nonBlankRawAssignments.map((assignment) => ({
          course_id: insertedCourse.id,
          title: assignment.title,
          due_date: assignment.dueDate,
          due_time: defaultDueTime(assignment.dueDate, assignment.dueTime),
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

// 학기리포트의 "수강 기록" 화면에서 학점·평점을 입력/수정할 때 쓴다. 성적이 아직 안 나왔으면
// grade는 null로 둘 수 있다.
export async function updateCourseGradeInfo(
  supabase: TypedClient,
  courseId: string,
  input: { creditHours: number | null; grade: string | null }
): Promise<void> {
  const { error } = await supabase
    .from("courses")
    .update({ credit_hours: input.creditHours, grade: input.grade })
    .eq("id", courseId);

  if (error) {
    throw new Error(error.message);
  }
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

// 시간표 캡처로 수업 시간을 채울 때(/semester/timetable) — 과목마다 "지금 수업 시간 → 바뀔 시간"을 보여주려고
// 과목 이름과 수업 시간만 함께 불러온다.
export async function loadCoursesWithMeetings(
  supabase: TypedClient
): Promise<{ id: string; name: string; meetings: ClassMeeting[] }[]> {
  const { data, error } = await supabase
    .from("courses")
    .select("id, name, course_meetings(weekday, start_time, end_time)")
    .order("created_at", { ascending: true });
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    meetings: (row.course_meetings ?? []).map((meeting) => ({
      weekday: meeting.weekday,
      startTime: meeting.start_time.slice(0, 5),
      endTime: meeting.end_time.slice(0, 5),
    })),
  }));
}

export type CourseAssignmentOption = { id: string; title: string };

// "그냥 집중하기"(즉석 집중 기록) 완료 화면에서 "이 과목의 무슨 과제 하셨어요?" 고를 때 쓴다 —
// 이미 끝낸(is_completed) 과제는 골라봐야 의미가 없으니 아직 안 끝난 과제만 보여준다.
export async function loadCourseAssignmentOptions(
  supabase: TypedClient,
  courseId: string
): Promise<CourseAssignmentOption[]> {
  const { data, error } = await supabase
    .from("assignments")
    .select("id, title")
    .eq("course_id", courseId)
    .eq("is_completed", false)
    .order("due_date", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return data ?? [];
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
      id: row.id,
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

// 예전엔 assignments에 update 정책이 없어서 통째로 지우고 다시 넣었는데, 그러면 남아있는 과제도
// 매번 새 id로 다시 만들어져서 schedule_blocks.assignment_id 연결이 끊겼다(FK가 on delete set null
// 이라 기존 캘린더 일정은 안 지워지고 그냥 연결만 끊김) — 그 상태에서 자동 배치가 다시 돌면 "이미
// 배치된 과제"를 못 알아보고 똑같은 과제를 또 배치해서 캘린더에 같은 일정이 중복으로 쌓이는 실제
// 버그가 있었다. 0015 마이그레이션으로 update 정책이 생긴 뒤로는, id가 있는 과제는 진짜 update로
// 그대로 유지하고, id가 없는(새로 추가된) 과제만 insert, 화면에서 빠진 과제만 delete한다.
// 이름도 안 적고 마감일도 안 고른 완전히 빈 과제 행 — "+ 과제 추가"를 눌러놓고 아무것도
// 안 채운 채 다른 데를 고치거나 화면을 나가면, 그 빈 행은 저장하지 않고 자동으로 사라지게 한다.
function isBlankAssignment(assignment: AssignmentInput): boolean {
  return assignment.title.trim() === "" && assignment.dueDate === null;
}

export async function replaceCourseAssignments(
  supabase: TypedClient,
  courseId: string,
  assignments: AssignmentInput[]
): Promise<void> {
  const nonBlankAssignments = assignments.filter((a) => !isBlankAssignment(a));

  const { data: existingRows, error: loadError } = await supabase
    .from("assignments")
    .select("id, due_date")
    .eq("course_id", courseId);
  if (loadError) {
    throw new Error(loadError.message);
  }

  const existingById = new Map((existingRows ?? []).map((row) => [row.id, row]));
  const incomingIds = new Set(nonBlankAssignments.filter((a) => a.id).map((a) => a.id as string));

  const idsToDelete = [...existingById.keys()].filter((id) => !incomingIds.has(id));
  const toUpdate = nonBlankAssignments.filter((a) => a.id && existingById.has(a.id as string));
  const toInsert = nonBlankAssignments.filter((a) => !a.id || !existingById.has(a.id as string));

  if (idsToDelete.length > 0) {
    const { error: deleteError } = await supabase.from("assignments").delete().in("id", idsToDelete);
    if (deleteError) {
      throw new Error(deleteError.message);
    }
  }

  // 마감일이 실제로 바뀐 것만 "새로 확인이 필요한 변경"으로 보고 중복 검사 대상에 넣는다 —
  // 안 바뀐 과제까지 매번 다시 검사하면, 한 번 "아니에요"로 확인해서 지운 표시가 다른 과제를
  // 고칠 때마다 자꾸 되살아난다.
  const changedUpdateIds: string[] = [];

  if (toUpdate.length > 0) {
    const results = await Promise.all(
      toUpdate.map((assignment) => {
        const before = existingById.get(assignment.id as string);
        if (before && before.due_date !== assignment.dueDate) {
          changedUpdateIds.push(assignment.id as string);
        }
        return supabase
          .from("assignments")
          .update({
            title: assignment.title,
            due_date: assignment.dueDate,
            due_time: defaultDueTime(assignment.dueDate, assignment.dueTime),
          })
          .eq("id", assignment.id as string);
      })
    );
    const firstError = results.find((result) => result.error)?.error;
    if (firstError) {
      throw new Error(firstError.message);
    }
  }

  let insertedIds: string[] = [];
  if (toInsert.length > 0) {
    const { data: insertedRows, error: insertError } = await supabase
      .from("assignments")
      .insert(
        toInsert.map((assignment) => ({
          course_id: courseId,
          title: assignment.title,
          due_date: assignment.dueDate,
          due_time: defaultDueTime(assignment.dueDate, assignment.dueTime),
        }))
      )
      .select("id");
    if (insertError) {
      throw new Error(insertError.message);
    }
    insertedIds = (insertedRows ?? []).map((row) => row.id);
  }

  const freshIds = [...changedUpdateIds, ...insertedIds];
  if (freshIds.length > 0) {
    await flagAssignmentDuplicates(supabase, courseId, freshIds);
  }
}

// 방금 새로 추가되거나 마감일이 바뀐 과제들에 대해서만, 같은 과목 안에 마감일이 같은 다른
// 과제가 있는지 확인해서 있으면 서로 "혹시 같은 과제 아니에요?" 표시를 붙여준다. 이미 표시가
// 있는 과제는 건드리지 않는다(사용자가 전에 확인했을 수도 있으니).
async function flagAssignmentDuplicates(
  supabase: TypedClient,
  courseId: string,
  freshIds: string[]
): Promise<void> {
  const { data: rows, error } = await supabase
    .from("assignments")
    .select("id, due_date, possible_duplicate_of_assignment_id")
    .eq("course_id", courseId)
    .not("due_date", "is", null);
  if (error) {
    throw new Error(error.message);
  }

  const all = rows ?? [];
  const updates: { id: string; duplicateOfId: string }[] = [];

  for (const freshId of freshIds) {
    const fresh = all.find((row) => row.id === freshId);
    if (!fresh || fresh.possible_duplicate_of_assignment_id) continue;
    const other = all.find((row) => row.id !== freshId && row.due_date === fresh.due_date);
    if (other) {
      updates.push({ id: freshId, duplicateOfId: other.id });
    }
  }

  if (updates.length > 0) {
    const results = await Promise.all(
      updates.map((update) =>
        supabase
          .from("assignments")
          .update({ possible_duplicate_of_assignment_id: update.duplicateOfId })
          .eq("id", update.id)
      )
    );
    const firstError = results.find((result) => result.error)?.error;
    if (firstError) {
      throw new Error(firstError.message);
    }
  }
}

export type AssignmentDuplicatePair = {
  id: string;
  title: string;
  dueDate: string;
  duplicateOfId: string;
  duplicateOfTitle: string;
};

// 과목 상세 화면에서 "혹시 같은 과제 아니에요?" 배너를 띄우기 위해 불러온다.
//
// 상대방 과제 제목은 자기참조 embed(assignments!possible_duplicate_of_assignment_id(title))로
// 한 번에 가져오려 했지만, PostgREST가 자기참조 관계의 방향을 반대로(나를 가리키는 행들) 해석해서
// 엉뚱한 쪽이 나오는 걸 확인했다 — 그래서 따로 한 번 더 조회해서 직접 매칭한다.
export async function loadAssignmentDuplicatePairs(
  supabase: TypedClient,
  courseId: string
): Promise<AssignmentDuplicatePair[]> {
  const { data, error } = await supabase
    .from("assignments")
    .select("id, title, due_date, possible_duplicate_of_assignment_id")
    .eq("course_id", courseId)
    .not("possible_duplicate_of_assignment_id", "is", null);
  if (error) {
    throw new Error(error.message);
  }

  const rows = (data ?? []).filter((row) => row.due_date && row.possible_duplicate_of_assignment_id);
  const targetIds = [...new Set(rows.map((row) => row.possible_duplicate_of_assignment_id as string))];
  const titleById = new Map<string, string>();
  if (targetIds.length > 0) {
    const { data: targets, error: targetsError } = await supabase
      .from("assignments")
      .select("id, title")
      .in("id", targetIds);
    if (targetsError) {
      throw new Error(targetsError.message);
    }
    for (const target of targets ?? []) {
      titleById.set(target.id, target.title);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    dueDate: row.due_date as string,
    duplicateOfId: row.possible_duplicate_of_assignment_id as string,
    duplicateOfTitle: titleById.get(row.possible_duplicate_of_assignment_id as string) ?? "등록된 과제",
  }));
}

// "맞아요" — 둘 중 고른 쪽 과제를 지운다.
export async function confirmAssignmentDuplicate(
  supabase: TypedClient,
  assignmentIdToDelete: string
): Promise<void> {
  const { error } = await supabase.from("assignments").delete().eq("id", assignmentIdToDelete);
  if (error) {
    throw new Error(error.message);
  }
}

// "아니에요, 둘 다 둘게요" — 의심 표시만 지운다.
export async function dismissAssignmentDuplicate(supabase: TypedClient, assignmentId: string): Promise<void> {
  const { error } = await supabase
    .from("assignments")
    .update({ possible_duplicate_of_assignment_id: null })
    .eq("id", assignmentId);
  if (error) {
    throw new Error(error.message);
  }
}

// 과목을 삭제한다 — assignments/course_meetings는 DB에서 cascade로 같이 삭제되고,
// 이미 배치된 schedule_blocks는 (on delete set null이라) course_id만 비워진 채 남는다.
export async function deleteCourse(supabase: TypedClient, courseId: string): Promise<void> {
  // schedule_blocks.course_id는 on delete set null이라, 과목만 지우면 관련 일정(수업/공부 시간)은
  // 캘린더에 course_id만 빈 채로 계속 남는다 — 과목 자체가 없어졌는데 그 과목 관련 일정만 캘린더에
  // 남아있으면 혼란스러우니, 과목을 지우기 전에 그 과목의 일정부터 먼저 지운다.
  const { error: blocksError } = await supabase
    .from("schedule_blocks")
    .delete()
    .eq("course_id", courseId);
  if (blocksError) {
    throw new Error(blocksError.message);
  }

  const { error } = await supabase.from("courses").delete().eq("id", courseId);
  if (error) {
    throw new Error(error.message);
  }
}

// 캘린더에서 일정 하나(schedule_blocks.assignment_id)에 연결된 과제 하나만 불러온다 —
// 일정 상세 화면에서 "이 일정이 어떤 과제인지" 보여주고 고칠 수 있게 하기 위함.
export async function loadAssignmentById(
  supabase: TypedClient,
  assignmentId: string
): Promise<AssignmentInput | null> {
  const { data, error } = await supabase
    .from("assignments")
    .select("title, due_date, due_time")
    .eq("id", assignmentId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) return null;

  return {
    title: data.title,
    dueDate: data.due_date,
    dueTime: data.due_time?.slice(0, 5) ?? null,
  };
}

export type AssignmentDetail = AssignmentInput & {
  id: string;
  courseId: string;
  courseName: string;
  isCompleted: boolean;
  // "공부 시간 안 잡기"(0055)
  skipStudyPlacement: boolean;
};

// "과제 모아보기" 상세 화면용 — 어느 과목 소속인지까지 같이 필요해서 loadAssignmentById와 따로 둔다.
export async function loadAssignmentDetail(
  supabase: TypedClient,
  assignmentId: string
): Promise<AssignmentDetail | null> {
  const { data, error } = await supabase
    .from("assignments")
    .select("id, title, due_date, due_time, course_id, courses(name), is_completed, skip_study_placement")
    .eq("id", assignmentId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) return null;

  return {
    id: data.id,
    title: data.title,
    dueDate: data.due_date,
    dueTime: data.due_time?.slice(0, 5) ?? null,
    courseId: data.course_id,
    courseName: (data.courses as { name: string } | null)?.name ?? "",
    isCompleted: data.is_completed,
    skipStudyPlacement: data.skip_study_placement,
  };
}

// 과제 상세의 "완료" 버튼 — 완료로 표시하면 홈의 "다가오는 과제"와 과제 모아보기 목록에서
// 더 이상 보이지 않는다(upcomingAssignments.ts에서 is_completed를 걸러낸다).
export async function setAssignmentCompleted(
  supabase: TypedClient,
  assignmentId: string,
  isCompleted: boolean
): Promise<void> {
  const { error } = await supabase
    .from("assignments")
    .update({ is_completed: isCompleted })
    .eq("id", assignmentId);

  if (error) {
    throw new Error(error.message);
  }
}

// 과제 상세의 "삭제" 버튼 — schedule_blocks.assignment_id는 on delete set null이라, 과제만 지우면
// 이미 배치된 공부 세션은 캘린더에 연결 없이 그대로 남는다. 과목 삭제(deleteCourse)·정기 일정
// 삭제와 같은 이유로, 과제를 지우기 전에 그 과제로 배치된 일정부터 먼저 지운다.
export async function deleteAssignment(supabase: TypedClient, assignmentId: string): Promise<void> {
  const { error: blocksError } = await supabase
    .from("schedule_blocks")
    .delete()
    .eq("assignment_id", assignmentId);
  if (blocksError) {
    throw new Error(blocksError.message);
  }

  const { error } = await supabase.from("assignments").delete().eq("id", assignmentId);
  if (error) {
    throw new Error(error.message);
  }
}

// 캘린더 일정 상세에서 연결된 과제를 그 자리에서 바로 고칠 때 쓴다(id는 그대로 유지) — 0015
// 마이그레이션에서 assignments에 처음 추가된 update 정책 덕분에, 다른 과제 편집처럼 통째로
// 지우고 다시 넣지 않아도 된다.
export async function updateAssignmentById(
  supabase: TypedClient,
  assignmentId: string,
  patch: AssignmentInput
): Promise<void> {
  const { error } = await supabase
    .from("assignments")
    .update({
      title: patch.title,
      due_date: patch.dueDate,
      due_time: defaultDueTime(patch.dueDate, patch.dueTime),
    })
    .eq("id", assignmentId);

  if (error) {
    throw new Error(error.message);
  }
}

// 과목 없이(또는 과목은 있지만 과제 연결 없이) 만들어진 공부 일정을 캘린더 상세에서 "이제라도" 과제로
// 등록할 때 쓴다 — 예전 quickadd로 과목을 안 고르고 제목에만 과목명을 적어 넣은 일정 등, 애초에
// courses/assignments와 아무 연결이 없던 것도 여기서 과목을 고르면 바로 연결까지 끝난다.
export async function createAssignmentForScheduleBlock(
  supabase: TypedClient,
  // dueTime: 사용자가 직접 고른 마감 시각("HH:mm") — 하루 종일 일정을 등록할 때 묻는다. 없으면 아래 규칙대로.
  input: { blockId: string; courseId: string; title: string; dueDate: string | null; dueTime?: string }
): Promise<AssignmentInput & { id: string }> {
  // 이 블록이 캘린더 가져오기로 생긴 거면(calendar_import_id 있음), 그 출처를 과제에도 남겨둔다 —
  // 나중에 그 캘린더 가져오기를 지우면 "거기서 생긴" 이 과제도 같이 정리되게 하기 위함
  // (직접 입력/강의계획서로 만든 과제는 이 값이 없어서 캘린더를 지워도 안 건드려진다).
  const { data: existingBlock } = await supabase
    .from("schedule_blocks")
    .select("calendar_import_id, starts_at, ends_at, tone")
    .eq("id", input.blockId)
    .maybeSingle();
  const isImported = Boolean(existingBlock?.calendar_import_id);

  // 0분짜리 일정(외부 캘린더의 "18:00 마감" 같은 마감 표시)이면 그 시각을 과제 마감 시각으로 쓴다 —
  // 예전엔 항상 기본값 23:59로 저장돼서 실제 마감(18:00)과 달랐다. 길이가 있는 일정은 그대로 23:59.
  const isDeadlineMarker =
    existingBlock && Date.parse(existingBlock.starts_at) === Date.parse(existingBlock.ends_at);
  const markerTime = isDeadlineMarker
    ? new Date(existingBlock.starts_at).toLocaleTimeString("ko-KR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Seoul",
      })
    : null;
  const dueTime = defaultDueTime(input.dueDate, input.dueTime ?? markerTime);
  const { data: assignment, error: insertError } = await supabase
    .from("assignments")
    .insert({
      course_id: input.courseId,
      title: input.title,
      due_date: input.dueDate,
      due_time: dueTime,
      created_from_calendar_import_id: existingBlock?.calendar_import_id ?? null,
    })
    .select("id")
    .single();

  if (insertError || !assignment) {
    throw new Error(insertError?.message ?? "과제를 만들지 못했어요.");
  }

  // tone을 study로 맞춘다 — 가져온 캘린더 일정(personal)을 "과제로 등록하기"로 과제화할 때도
  // 쓰이는 함수라서, 이후로는 일반 study 일정과 똑같이(스케줄 재배치 중복 방지, 완료 처리 등) 취급되게 한다.
  // possible_duplicate_of_assignment_id도 같이 지운다 — 등록 전에 "같은 과제일 수도 있어요"로
  // 표시돼 있던 거면, 이제 이 블록 자체가 진짜 과제가 됐으니 그 표시가 남아있으면 안 된다(남아있으면
  // 캘린더의 중복 배너가 계속 뜨고, "맞아요, 지우기"를 누르면 방금 등록한 과제 일정이 그대로 삭제돼버림).
  // 단, 가져온 캘린더 일정이면 공부로 바꾸지 않는다 — 그 일정은 "과제로 등록된 마감 표시"로만 남고 화면에서 사라지며
  // (isRegisteredImportMarker), 공부 일정은 따로 새로 잡는다(2026-12-02). 하루 종일 일정이 공부가 되면 리포트·알림이 꼬였다.
  const { error: linkError } = await supabase
    .from("schedule_blocks")
    .update({
      course_id: input.courseId,
      assignment_id: assignment.id,
      tone: isImported ? existingBlock?.tone ?? "personal" : "study",
      possible_duplicate_of_assignment_id: null,
    })
    .eq("id", input.blockId);

  if (linkError) {
    throw new Error(linkError.message);
  }

  return { id: assignment.id, title: input.title, dueDate: input.dueDate, dueTime };
}

// 이미 연결된 과제를 "다른 과목 걸로 잘못 골랐다" 싶을 때 과목을 다시 고를 수 있게 한다 —
// assignments.course_id(진짜 FK)와, 이 과제에 연결된 schedule_blocks(나눠서 하기로 여러 개로
// 쪼개졌을 수도 있으니 전부) 의 course_id를 새 과목으로 같이 옮긴다. 제목의 [과목명] 접두어는
// 호출한 쪽에서 새로 붙여서 따로 저장한다.
export async function moveAssignmentToCourse(
  supabase: TypedClient,
  input: { assignmentId: string; courseId: string }
): Promise<void> {
  const { error: assignmentError } = await supabase
    .from("assignments")
    .update({ course_id: input.courseId })
    .eq("id", input.assignmentId);
  if (assignmentError) {
    throw new Error(assignmentError.message);
  }

  const { error: blockError } = await supabase
    .from("schedule_blocks")
    .update({ course_id: input.courseId })
    .eq("assignment_id", input.assignmentId);
  if (blockError) {
    throw new Error(blockError.message);
  }
}
