// 스트릭 마일스톤 판정 — DB 접근 없는 순수 함수 (placeStudyBlocks.ts와 같은 패턴).
// "이번에 완료 처리로 스트릭이 새로 이 숫자를 넘었는지"만 계산한다.

export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100] as const;
export type StreakMilestone = (typeof STREAK_MILESTONES)[number];

export const MILESTONE_MESSAGES: Record<StreakMilestone, string> = {
  3: "좋은 시작이에요",
  7: "일주일 완주!",
  14: "2주 연속, 습관이 되어가고 있어요",
  30: "한 달 연속, 대단해요",
  60: "두 달 연속 — 이제 전문가예요",
  100: "100일 연속! 놀라운 기록이에요",
};

export type MilestoneResult = {
  reached: StreakMilestone | null; // 이번에 새로 달성한 마일스톤, 없으면 null
};

// streakBefore < milestone <= streakAfter 인 마일스톤을 찾는다.
// streakBefore를 모르는 경우(null)는 "새로 달성했는지" 판단할 기준이 없으므로,
// streakAfter가 마일스톤 값과 정확히 같을 때만 보수적으로 달성으로 본다.
export function checkMilestone(streakBefore: number | null, streakAfter: number): MilestoneResult {
  if (streakBefore === null) {
    return { reached: STREAK_MILESTONES.find((milestone) => milestone === streakAfter) ?? null };
  }

  return {
    reached:
      STREAK_MILESTONES.find((milestone) => streakBefore < milestone && milestone <= streakAfter) ??
      null,
  };
}
