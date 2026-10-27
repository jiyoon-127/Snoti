import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { addDaysIso, todayDateOnly, weekdayIndexMonFirst } from "@/lib/scheduling/format";
import { MIDTERM_SUBSTITUTE_TITLE, FINAL_SUBSTITUTE_TITLE } from "@/lib/scheduling/examSubstitute";

type TypedClient = SupabaseClient<Database>;

export type UpcomingExam = {
  courseId: string;
  courseName: string;
  kind: "midterm" | "final";
  examLabel: "중간고사" | "기말고사";
  examDateIso: string;
  daysUntil: number;
  gradeWeightPercent: number;
  // 과제로 대체된 시험이면 그 과제 id — 홈 화면에서 눌렀을 때 시험 플랜 대신 과제 수정 화면으로
  // 보내기 위함(examHub.ts의 ExamHubEntry와 같은 이유).
  assignmentId: string | null;
};

// 시험 며칠 전부터 홈 "시험 준비" 탭을 보여줄지 — 명세 목업(ui_designs/19_exam_plan.png)의
// D-14 기준과 맞췄다. 이 범위 밖이면(=시험 기간이 아니면) 탭 자체가 안 보인다.
export const EXAM_PERIOD_WINDOW_DAYS = 14;

// 홈 "시험 계획" 버튼을 보여줄 기간 — 어떤 시험이든 그 시험 14일 전부터, 그 시험이 있는 주(월~일)의
// 일요일까지. 지난 시험도 같은 주 안이면 포함한다 — 월·금에 시험이 있으면 금요일 시험이 끝난
// 주말에도 아직 "시험 주간"이라 버튼이 남아 있어야 하기 때문.
export function isExamPlanPeriod(examDates: string[], todayIso: string): boolean {
  return examDates.some((date) => {
    const periodStart = addDaysIso(date, -EXAM_PERIOD_WINDOW_DAYS);
    const examWeekSunday = addDaysIso(date, 6 - weekdayIndexMonFirst(`${date}T12:00:00+09:00`));
    return todayIso >= periodStart && todayIso <= examWeekSunday;
  });
}

export type UpcomingExamsResult = {
  exams: UpcomingExam[];
  // 홈 "시험 계획" 버튼을 보여줄지 (isExamPlanPeriod)
  showExamPlan: boolean;
};

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (new Date(`${toIso}T00:00:00Z`).getTime() - new Date(`${fromIso}T00:00:00Z`).getTime()) /
      (24 * 60 * 60 * 1000)
  );
}

// 홈 화면 "시험 준비" 탭용 — 모든 과목의 중간/기말고사 중 시험 기간(EXAM_PERIOD_WINDOW_DAYS)
// 안에 든 것들을 전부, 가까운 순으로 반환한다. 하나도 없으면 빈 배열 — 그러면 탭이 숨겨진다.
// (예전엔 가장 가까운 시험 하나만 보여줬는데, 여러 과목 시험이 겹쳐 있으면 다른 과목 시험을
// 놓칠 수 있다는 피드백을 받아서 전부 보여주는 걸로 바꿨다.)
export async function loadUpcomingExam(supabase: TypedClient): Promise<UpcomingExamsResult> {
  const todayIso = todayDateOnly();

  const { data: courses, error } = await supabase
    .from("courses")
    .select(
      "id, name, midterm_date, final_date, grade_weight_midterm, grade_weight_final, assignments(id, title, due_date)"
    );

  if (error) {
    throw new Error(error.message);
  }

  const exams: UpcomingExam[] = [];
  // 지난 시험까지 포함한 모든 시험 날짜 — "시험 계획" 버튼 기간 계산용
  const allExamDates: string[] = [];

  for (const course of courses ?? []) {
    // 시험 대신 과제로 대체한 경우 courses.midterm_date/final_date는 null이라, 그 대체 과제의
    // 마감일을 대신 시험 날짜로 쳐준다 — 안 그러면 대체한 시험은 "시험 준비" 카드에서 영영 빠진다.
    const midtermSub = course.assignments?.find((a) => a.title === MIDTERM_SUBSTITUTE_TITLE) ?? null;
    const finalSub = course.assignments?.find((a) => a.title === FINAL_SUBSTITUTE_TITLE) ?? null;

    const candidates: {
      kind: "midterm" | "final";
      label: "중간고사" | "기말고사";
      date: string | null;
      weight: number;
      assignmentId: string | null;
    }[] = [
      {
        kind: "midterm",
        label: "중간고사",
        date: course.midterm_date ?? midtermSub?.due_date ?? null,
        weight: course.grade_weight_midterm,
        assignmentId: midtermSub?.id ?? null,
      },
      {
        kind: "final",
        label: "기말고사",
        date: course.final_date ?? finalSub?.due_date ?? null,
        weight: course.grade_weight_final,
        assignmentId: finalSub?.id ?? null,
      },
    ];

    for (const candidate of candidates) {
      if (candidate.date) allExamDates.push(candidate.date);
      if (!candidate.date || candidate.date < todayIso) continue;
      const daysUntil = daysBetween(todayIso, candidate.date);
      if (daysUntil > EXAM_PERIOD_WINDOW_DAYS) continue;
      exams.push({
        courseId: course.id,
        courseName: course.name,
        kind: candidate.kind,
        examLabel: candidate.label,
        examDateIso: candidate.date,
        daysUntil,
        gradeWeightPercent: Math.round(candidate.weight),
        assignmentId: candidate.assignmentId,
      });
    }
  }

  exams.sort((a, b) => a.daysUntil - b.daysUntil);
  return { exams, showExamPlan: isExamPlanPeriod(allExamDates, todayIso) };
}
