import type { GradeWeights } from "@/components/features/syllabus/GradeWeightsField";
import type { AssignmentInput } from "@/components/features/syllabus/AssignmentsField";

export type ClassMeeting = { weekday: number; startTime: string; endTime: string };

export type Course = {
  id: string;
  name: string;
  assignmentsSummary: string;
  weights: GradeWeights;
  weightsNeedsReview: boolean;
  meetings: ClassMeeting[];
  meetingsNeedsReview: boolean;
  // 중간/기말고사는 ISO 날짜(YYYY-MM-DD)로만 들고 다니고, 화면 표시용 문구는
  // formatKoreanDateWithWeekday로 그때그때 만든다 — 표시용 문자열을 별도로 들고 있으면
  // 자유 입력 수정 시 이 값과 실제 저장용 ISO 값이 따로 놀 위험이 있다.
  midtermDateIso: string | null;
  finalDateIso: string | null;
  rawAssignments: AssignmentInput[];
  // AI 분석 자체가 실패했을 때(예: API 사용량 한도 초과)만 채워진다 — 그냥 정보가
  // 부족해서 "확인 필요"로 표시되는 것과는 구분해서 사용자에게 실패 이유를 보여준다.
  analysisFailed: boolean;
  analysisErrorMessage: string | null;
};
