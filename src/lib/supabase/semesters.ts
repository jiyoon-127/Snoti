import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type TypedClient = SupabaseClient<Database>;

// customLabel: undefined면 "이 값은 안 건드린다"(기존 저장된 값 유지), null/빈 문자열이면
// "직접 정한 이름을 지운다"(자동 계산으로 되돌림) — 구분이 필요한 이유는 아래 saveSemester 주석 참고.
export type SemesterInput = { startDate: string; endDate: string; customLabel?: string | null };

// 학기 시작월로 "N학기"를 가른다 — 1~7월 시작이면 1학기(봄), 8~12월 시작이면 2학기(가을).
// 예전엔 화면마다 "2026년 1학기"로 아예 고정돼 있어서, 2학기에 등록한 과목도 전부 1학기라고
// 떴었다.
export function semesterLabelFor(startDateIso: string): string {
  const [year, month] = startDateIso.split("-").map(Number);
  return `${year}년 ${month <= 7 ? 1 : 2}학기`;
}

// 화면에 보여줄 "진짜" 학기 이름 — 사용자가 직접 정한 이름(custom_label)이 있으면 그걸, 없으면
// 자동 계산한 이름을 쓴다.
export function effectiveSemesterLabel(semester: { startDate: string; customLabel?: string | null }): string {
  const trimmed = semester.customLabel?.trim();
  return trimmed ? trimmed : semesterLabelFor(semester.startDate);
}

// 학기를 저장한 직후 — 학기 미지정(semester_id 없음) 과목 중 과제 마감일이나 중간·기말 시험일이
// 하나라도 이 학기 기간(시작일~종료일) 안에 있으면 그 과목을 이 학기로 정한다. 이미 학기가 정해진
// 과목은 건드리지 않는다.
async function assignUnsetCoursesBySchedule(
  supabase: TypedClient,
  semester: { id: string; startDate: string; endDate: string }
): Promise<void> {
  const { data: courses, error: coursesError } = await supabase
    .from("courses")
    .select("id, midterm_date, final_date")
    .is("semester_id", null);
  if (coursesError) {
    throw new Error(coursesError.message);
  }
  if (!courses || courses.length === 0) return;

  const inSemester = (date: string | null) =>
    date !== null && date.slice(0, 10) >= semester.startDate && date.slice(0, 10) <= semester.endDate;

  const matched = new Set(
    courses.filter((course) => inSemester(course.midterm_date) || inSemester(course.final_date)).map((course) => course.id)
  );

  const { data: assignments, error: assignmentsError } = await supabase
    .from("assignments")
    .select("course_id")
    .in("course_id", courses.map((course) => course.id))
    .gte("due_date", semester.startDate)
    .lte("due_date", semester.endDate);
  if (assignmentsError) {
    throw new Error(assignmentsError.message);
  }
  for (const assignment of assignments ?? []) {
    matched.add(assignment.course_id);
  }

  if (matched.size === 0) return;
  const { error } = await supabase
    .from("courses")
    .update({ semester_id: semester.id })
    .in("id", Array.from(matched))
    .is("semester_id", null);
  if (error) {
    throw new Error(error.message);
  }
}

// 학기 시작일/종료일을 저장한다. "현재 학기"가 이미 있으면 그 학기 내용을 수정하는 것으로 보고
// 덮어쓰고, 없으면(첫 등록) 새로 만든다. 지난 학기 기록은 건드리지 않는다.
export async function saveSemester(
  supabase: TypedClient,
  input: SemesterInput
): Promise<{ id: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data: current, error: findError } = await supabase
    .from("semesters")
    .select("id")
    .eq("user_id", user.id)
    .eq("is_current", true)
    .maybeSingle();

  if (findError) {
    throw new Error(findError.message);
  }

  if (current) {
    // customLabel이 undefined면(이 입력칸이 아예 없는 화면에서 호출한 경우) 기존에 저장된 이름을
    // 그대로 둔다 — 안 그러면 "학기 직접 입력" 화면이 아닌 다른 경로(강의계획서 업로드 검토 화면)
    // 에서 저장할 때마다 애써 지어둔 이름이 매번 지워진다.
    const updatePayload: { start_date: string; end_date: string; custom_label?: string | null } = {
      start_date: input.startDate,
      end_date: input.endDate,
    };
    if (input.customLabel !== undefined) {
      updatePayload.custom_label = input.customLabel;
    }

    const { data, error } = await supabase
      .from("semesters")
      .update(updatePayload)
      .eq("id", current.id)
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? "학기 정보를 저장하지 못했어요.");
    }

    await assignUnsetCoursesBySchedule(supabase, { id: data.id, ...input });
    return data;
  }

  const { data, error } = await supabase
    .from("semesters")
    .insert({
      user_id: user.id,
      start_date: input.startDate,
      end_date: input.endDate,
      custom_label: input.customLabel ?? null,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "학기 정보를 저장하지 못했어요.");
  }

  await assignUnsetCoursesBySchedule(supabase, { id: data.id, ...input });
  return data;
}

// "다음 학기 시작하기"에서만 호출한다 — 지금 학기는 지난 학기로 넘기고(is_current=false),
// 새 학기를 현재 학기로 만든다. 과목/일정은 그대로 두고(시작·종료일로 자연히 구분됨), 새로 등록하면 된다.
export async function startNewSemester(
  supabase: TypedClient,
  input: SemesterInput
): Promise<{ id: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error: closeError } = await supabase
    .from("semesters")
    .update({ is_current: false })
    .eq("user_id", user.id)
    .eq("is_current", true);

  if (closeError) {
    throw new Error(closeError.message);
  }

  const { data, error } = await supabase
    .from("semesters")
    .insert({
      user_id: user.id,
      start_date: input.startDate,
      end_date: input.endDate,
      custom_label: input.customLabel ?? null,
      is_current: true,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "새 학기를 시작하지 못했어요.");
  }

  await assignUnsetCoursesBySchedule(supabase, { id: data.id, ...input });
  return data;
}

// 저장된 "현재 학기" 시작일/종료일을 불러온다 (아직 등록 안 했으면 null).
export async function loadSemester(supabase: TypedClient): Promise<SemesterInput | null> {
  const { data, error } = await supabase
    .from("semesters")
    .select("start_date, end_date, custom_label")
    .eq("is_current", true)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data
    ? { startDate: data.start_date, endDate: data.end_date, customLabel: data.custom_label }
    : null;
}

// 리포트의 "지난 학기 대비" 비교용 — 가장 최근에 끝난(is_current=false) 학기. 없으면 null(비교 불가).
export async function loadPreviousSemester(supabase: TypedClient): Promise<SemesterInput | null> {
  const { data, error } = await supabase
    .from("semesters")
    .select("start_date, end_date")
    .eq("is_current", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? { startDate: data.start_date, endDate: data.end_date } : null;
}

// 과목의 학기(courses.semester_id, 0054) — 새로 만드는 과목은 현재 학기로 정한다(KLMS·시간표 "새 과목").
export async function loadCurrentSemesterId(supabase: TypedClient): Promise<string | null> {
  const { data, error } = await supabase.from("semesters").select("id").eq("is_current", true).maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data?.id ?? null;
}

export type SemesterOption = { id: string; label: string; isCurrent: boolean };

// 과목 화면의 "학기" 드롭다운 — 학기 설정·"다음 학기 시작하기"로 만들어진 학기들, 최근 학기가 먼저.
export async function loadSemesterOptions(supabase: TypedClient): Promise<SemesterOption[]> {
  const { data, error } = await supabase
    .from("semesters")
    .select("id, start_date, custom_label, is_current")
    .order("start_date", { ascending: false });
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    label: effectiveSemesterLabel({ startDate: row.start_date, customLabel: row.custom_label }),
    isCurrent: row.is_current,
  }));
}
