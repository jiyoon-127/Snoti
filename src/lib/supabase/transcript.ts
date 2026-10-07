import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { computeGpa } from "@/lib/grades";

type TypedClient = SupabaseClient<Database>;

export type TranscriptCourse = {
  id: string;
  name: string;
  creditHours: number | null;
  grade: string | null;
};

export type TranscriptSemesterGroup = {
  semesterId: string | null; // null = 어느 학기 범위에도 안 걸쳐진 과목들("학기 미지정")
  label: string;
  courses: TranscriptCourse[];
  gpa: number | null;
  totalCredits: number;
};

export type Transcript = {
  semesters: TranscriptSemesterGroup[]; // 최신 학기가 먼저
  cumulativeGpa: number | null;
  cumulativeCredits: number;
};

// courses에는 어느 학기 과목인지 표시하는 칸이 따로 없어서(semester_id 없음), 과목이 만들어진
// 시각(created_at)이 그 학기 기간 안에 들어가는지로 추측한다 — 보통 강의계획서 업로드/학기 설정이
// 그 학기 범위 안(또는 시작 직전)에 한꺼번에 일어나므로 실제로는 거의 항상 맞게 분류된다.
// 시작일보다 7일 더 일찍부터 허용하는 건, 학기 시작 전에 미리 강의계획서를 올려두는 경우를 위해서다.
function fallsWithinSemester(createdAt: string, startDate: string, endDate: string): boolean {
  const created = new Date(createdAt).getTime();
  const start = new Date(`${startDate}T00:00:00+09:00`).getTime() - 7 * 24 * 60 * 60 * 1000;
  const end = new Date(`${endDate}T23:59:59+09:00`).getTime();
  return created >= start && created <= end;
}

// 한국 대학 학사일정 기준 구분 — 3~6월은 1학기, 7~8월은 여름학기(계절학기), 9~12월은 2학기,
// 1~2월은 겨울학기(계절학기).
function semesterLabel(startDate: string): string {
  const [year, month] = startDate.split("-").map(Number);
  const season = month <= 2 ? "겨울학기" : month <= 6 ? "1학기" : month <= 8 ? "여름학기" : "2학기";
  return `${year}년 ${season}`;
}

export async function loadTranscript(supabase: TypedClient): Promise<Transcript> {
  const [{ data: semesterRows, error: semestersError }, { data: courseRows, error: coursesError }] =
    await Promise.all([
      supabase
        .from("semesters")
        .select("id, start_date, end_date")
        .order("start_date", { ascending: false }),
      supabase
        .from("courses")
        .select("id, name, credit_hours, grade, created_at")
        .order("created_at", { ascending: true }),
    ]);

  if (semestersError) throw new Error(semestersError.message);
  if (coursesError) throw new Error(coursesError.message);

  const semesterList = semesterRows ?? [];
  const courseList = courseRows ?? [];
  const assignedCourseIds = new Set<string>();

  const semesterGroups: TranscriptSemesterGroup[] = semesterList.map((semester) => {
    const courses = courseList
      .filter((course) => fallsWithinSemester(course.created_at, semester.start_date, semester.end_date))
      .map((course) => {
        assignedCourseIds.add(course.id);
        return { id: course.id, name: course.name, creditHours: course.credit_hours, grade: course.grade };
      });

    const { gpa, totalCredits } = computeGpa(
      courses.map((c) => ({ creditHours: c.creditHours, grade: c.grade }))
    );

    return {
      semesterId: semester.id,
      label: semesterLabel(semester.start_date),
      courses,
      gpa,
      totalCredits,
    };
  });

  const unassigned = courseList
    .filter((course) => !assignedCourseIds.has(course.id))
    .map((course) => ({ id: course.id, name: course.name, creditHours: course.credit_hours, grade: course.grade }));

  if (unassigned.length > 0) {
    const { gpa, totalCredits } = computeGpa(
      unassigned.map((c) => ({ creditHours: c.creditHours, grade: c.grade }))
    );
    semesterGroups.push({ semesterId: null, label: "학기 미지정", courses: unassigned, gpa, totalCredits });
  }

  const { gpa: cumulativeGpa, totalCredits: cumulativeCredits } = computeGpa(
    courseList.map((c) => ({ creditHours: c.credit_hours, grade: c.grade }))
  );

  return { semesters: semesterGroups, cumulativeGpa, cumulativeCredits };
}
