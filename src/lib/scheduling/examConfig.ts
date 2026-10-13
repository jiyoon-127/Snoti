// 시험 계획의 정책값은 이곳에서 조정한다. 기존 08~23시/60분 휴식 규칙은 배치기를 재사용한다.
export const STUDY_UTILIZATION_RATIO = 0.7;
export const MIN_INITIAL_ALLOCATION_RATIO = 0.65;
export const FEEDBACK_MIN = 0.75;
export const FEEDBACK_MAX = 1.35;
export const IMPORTANCE_WEIGHTS = [0.7, 0.85, 1, 1.2, 1.45];
export const DEFAULT_EXAM_DAILY_MAX_MINUTES = 180;
export const DEFAULT_EXAM_SESSION_MINUTES = 50;

export type ExamSettings = {
  importance: number;
  // 성적 비중 관점의 "중요도"와는 별개로, 범위 자체가 체감상 얼마나 어렵고 분량이 많은지(1~5) —
  // "단원별로 난이도가 다른데 시험 범위 입력할 때 반영할 수 있었으면" 하는 피드백으로 추가했다.
  // 단원별로 쪼개 입력하게 하면 너무 번거로워서, 시험 하나당 체감 난이도 하나로 단순화했다.
  difficulty: number;
  progress: number;
  examTime: string | null;
  sessionMinutes: number;
  adjustment: number;
  initialMinutes: number | null;
  dateAdjustments: Record<string, number>;
};

export const DEFAULT_EXAM_SETTINGS: ExamSettings = {
  importance: 3, difficulty: 3, progress: 0, examTime: null,
  sessionMinutes: DEFAULT_EXAM_SESSION_MINUTES,
  adjustment: 1, initialMinutes: null, dateAdjustments: {},
};

export type StudyFeedback = {
  courseId: string | null;
  action: "increase" | "decrease" | "maintain";
  intensity: number;
  date: string | null;
};

export function applyStudyFeedback(settings: ExamSettings, feedback: StudyFeedback): ExamSettings {
  const old = feedback.date ? settings.dateAdjustments[feedback.date] ?? 1 : settings.adjustment;
  const multiplier = feedback.action === "increase" ? 1 + 0.15 * feedback.intensity
    : feedback.action === "decrease" ? 1 - 0.1 * feedback.intensity : 1;
  const adjustment = feedback.action === "maintain" ? 1 : Math.max(FEEDBACK_MIN, Math.min(FEEDBACK_MAX, old * multiplier));
  return feedback.date
    ? { ...settings, dateAdjustments: { ...settings.dateAdjustments, [feedback.date]: adjustment } }
    : { ...settings, adjustment };
}
