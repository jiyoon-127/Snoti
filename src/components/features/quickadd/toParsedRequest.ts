import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";
import type { ParsedRequest, SplitSession, QuickAddReason } from "@/components/features/quickadd/types";
import type { QuickTaskPlan } from "@/lib/supabase/quickTasks";
import { toDateLabel, toTimeRangeLabel, toTimeLabel } from "@/lib/scheduling/format";

const CATEGORY_LABELS: Record<AnalyzedQuickTask["category"], string> = {
  course: "과목 과제",
  club: "동아리",
  appointment: "약속",
  other: "기타",
};

const REASON_TONE_CLASS: Record<string, string> = {
  마감: "bg-rose-50 dark:bg-rose-500/10 text-rose-500 dark:text-rose-400",
  중요도: "bg-sky-50 dark:bg-sky-500/10 text-sky-500 dark:text-sky-400",
  빈시간: "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  안내: "bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400",
};

// 캡처 직후(아직 배치 계산 전) 화면에 보여줄 요약 필드.
export function toQuickTaskSummary(task: AnalyzedQuickTask): {
  title: string;
  subject: string;
  type: string;
  dueFieldLabel: string;
  dueLabel: string;
  preference: string;
} {
  // "과목 과제"만 진짜 마감이 있는 일이고, 약속·동아리·기타는 "그 날 있는 일"이라 "마감"이라는
  // 말 자체가 안 어울린다 — 카테고리별로 라벨과 빈 값 안내 문구를 다르게 보여준다.
  const isDeadlineLike = task.category === "course";
  // 시각까지 정해져 있으면(23:59는 "시각 모름"·과제 기본 마감) 날짜 옆에 시각도 같이 보여준다 — 과제의 "18:00 마감"도.
  const hasExactTime = !!task.dueAt && !task.dueAt.includes("T23:59:00");
  return {
    title: task.title,
    // 과목을 못 알아들었을 때 종류 이름("과목 과제")이 과목 칸에 들어가 헷갈렸다.
    subject: task.courseNameGuess ?? (isDeadlineLike ? "과목 미정" : "없음"),
    type: CATEGORY_LABELS[task.category],
    dueFieldLabel: isDeadlineLike ? "마감" : "날짜",
    dueLabel: task.dueAt
      ? `${toDateLabel(task.dueAt)}${hasExactTime ? ` ${toTimeLabel(task.dueAt)}` : ""}`
      : isDeadlineLike
        ? "마감일 미정"
        : "날짜 미정",
    preference: task.prefersSplit ? "쪼개서 수행" : "한 번에 수행",
  };
}

// 배치 계산까지 끝난 뒤(AI 배치 결과 화면)에 보여줄 전체 데이터.
export function toParsedRequest(
  task: AnalyzedQuickTask,
  placement: QuickTaskPlan,
  transcript?: string
): ParsedRequest {
  const sessions: SplitSession[] = placement.placed.map((block, index) => ({
    order: index + 1,
    dateLabel: toDateLabel(block.startsAt),
    timeRangeLabel: toTimeRangeLabel(block.startsAt, block.endsAt),
    note: placement.placed.length > 1 ? `${index + 1}차` : "한 번에 진행",
  }));

  const reasons: QuickAddReason[] =
    placement.placed[0]?.reasons.map((reason) => ({
      tag: reason.tag,
      toneClass: REASON_TONE_CLASS[reason.tag] ?? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400",
      description: reason.description,
    })) ??
    (placement.unplacedMinutes > 0
      ? [
          {
            tag: "안내",
            toneClass: REASON_TONE_CLASS["안내"],
            description: "지금은 빈 시간을 찾지 못했어요. 나중에 다시 배치해볼게요.",
          },
        ]
      : []);

  return {
    transcript,
    ...toQuickTaskSummary(task), // 제목(title)도 여기 들어 있다
    sessions,
    reasons,
  };
}
