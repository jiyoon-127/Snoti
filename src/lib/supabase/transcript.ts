import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { computeGpa } from "@/lib/grades";
import { effectiveSemesterLabel } from "@/lib/supabase/semesters";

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

// (0054 전에는) courses에 어느 학기 과목인지 표시하는 칸이 없어서, 과목이 만들어진
// 시각(created_at)이 그 학기 기간 안에 들어가는지로 추측한다 — 보통 강의계획서 업로드/학기 설정이
// 그 학기 범위 안(또는 시작 직전)에 한꺼번에 일어나므로 실제로는 거의 항상 맞게 분류된다.
// 시작일보다 7일 더 일찍부터 허용하는 건, 학기 시작 전에 미리 강의계획서를 올려두는 경우를 위해서다.
const EARLY_REGISTRATION_MS = 7 * 24 * 60 * 60 * 1000;

function semesterWindow(semester: { start_date: string; end_date: string }) {
  return {
    start: new Date(`${semester.start_date}T00:00:00+09:00`).getTime() - EARLY_REGISTRATION_MS,
    end: new Date(`${semester.end_date}T23:59:59+09:00`).getTime(),
  };
}

// 과목이 어느 학기 것인지 고른다. 1) 등록 시각이 학기 범위(시작 7일 전~끝) 안이면 그 학기.
// 2) 어느 범위에도 안 들고 학기 시작보다 먼저 등록했으면 — 개강 한참 전에 미리 과목을 넣어둔 경우 —
//    등록한 뒤 처음 시작하는 학기(예전엔 "학기 미지정"으로 빠졌다). 3) 그 밖에는 null(학기 미지정).
export function semesterIdForCourse(
  createdAt: string,
  semesters: { id: string; start_date: string; end_date: string }[]
): string | null {
  const created = new Date(createdAt).getTime();
  const within = semesters.find((semester) => {
    const { start, end } = semesterWindow(semester);
    return created >= start && created <= end;
  });
  if (within) return within.id;
  const upcoming = semesters
    .filter((semester) => semesterWindow(semester).start > created)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  return upcoming[0]?.id ?? null;
}

export async function loadTranscript(supabase: TypedClient): Promise<Transcript> {
  const [{ data: semesterRows, error: semestersError }, { data: courseRows, error: coursesError }] =
    await Promise.all([
      supabase
        .from("semesters")
        .select("id, start_date, end_date, custom_label")
        .order("start_date", { ascending: false }),
      supabase
        .from("courses")
        .select("id, name, credit_hours, grade, created_at, semester_id")
        .order("created_at", { ascending: true }),
    ]);

  if (semestersError) throw new Error(semestersError.message);
  if (coursesError) throw new Error(coursesError.message);

  const semesterList = semesterRows ?? [];
  const courseList = courseRows ?? [];
  // 과목에 학기가 저장돼 있으면(0054, 과목 화면 드롭다운) 그걸 쓰고, 없을 때만 등록 시각으로 추측한다.
  const semesterIds = new Set(semesterList.map((semester) => semester.id));
  const semesterIdByCourse = new Map(
    courseList.map((course) => [
      course.id,
      course.semester_id && semesterIds.has(course.semester_id)
        ? course.semester_id
        : semesterIdForCourse(course.created_at, semesterList),
    ])
  );

  const semesterGroups: TranscriptSemesterGroup[] = semesterList.map((semester) => {
    const courses = courseList
      .filter((course) => semesterIdByCourse.get(course.id) === semester.id)
      .map((course) => ({ id: course.id, name: course.name, creditHours: course.credit_hours, grade: course.grade }));

    const { gpa, totalCredits } = computeGpa(
      courses.map((c) => ({ creditHours: c.creditHours, grade: c.grade }))
    );

    return {
      semesterId: semester.id,
      // 학기 탭과 같은 이름 — 계절학기는 학기 설정에서 이름을 직접 정하면 그대로 보인다.
      label: effectiveSemesterLabel({ startDate: semester.start_date, customLabel: semester.custom_label }),
      courses,
      gpa,
      totalCredits,
    };
  });

  const unassigned = courseList
    .filter((course) => semesterIdByCourse.get(course.id) === null)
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
