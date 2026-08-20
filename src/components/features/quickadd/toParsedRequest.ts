import type { AnalyzedQuickTask } from "@/app/api/quickadd/analyze/route";
import type { ParsedRequest, SplitSession, QuickAddReason } from "@/components/features/quickadd/types";
import type { QuickTaskPlacement } from "@/lib/supabase/quickTasks";
import { toDateLabel, toTimeRangeLabel } from "@/lib/scheduling/format";

const CATEGORY_LABELS: Record<AnalyzedQuickTask["category"], string> = {
  course: "과목 과제",
  club: "동아리",
  appointment: "약속",
  other: "기타",
};

const REASON_TONE_CLASS: Record<string, string> = {
  마감: "bg-rose-50 text-rose-500",
  중요도: "bg-sky-50 text-sky-500",
  빈시간: "bg-emerald-50 text-emerald-600",
  안내: "bg-amber-50 text-amber-600",
};

// 캡처 직후(아직 배치 계산 전) 화면에 보여줄 요약 필드.
export function toQuickTaskSummary(task: AnalyzedQuickTask): {
  subject: string;
  type: string;
  dueLabel: string;
  preference: string;
} {
  return {
    subject: task.courseNameGuess ?? CATEGORY_LABELS[task.category],
    type: CATEGORY_LABELS[task.category],
    dueLabel: task.dueAt ? toDateLabel(task.dueAt) : "마감일 미정",
    preference: task.prefersSplit ? "쪼개서 수행" : "한 번에 수행",
  };
}

// 배치 계산까지 끝난 뒤(AI 배치 결과 화면)에 보여줄 전체 데이터.
export function toParsedRequest(
  task: AnalyzedQuickTask,
  placement: QuickTaskPlacement,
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
      toneClass: REASON_TONE_CLASS[reason.tag] ?? "bg-slate-100 text-slate-500",
      description: reason.description,
    })) ??
    (placement.unplaced
      ? [
          {
            tag: "안내",
            toneClass: REASON_TONE_CLASS["안내"],
            description: "지금은 빈 시간을 찾지 못했어요. 나중에 다시 배치해볼게요.",
          },
        ]
      : []);

  return {
    title: task.title,
    transcript,
    ...toQuickTaskSummary(task),
    sessions,
    reasons,
  };
}
