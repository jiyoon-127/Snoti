import type { GradeWeights } from "@/components/features/syllabus/GradeWeightsField";

export type ClassMeeting = { weekday: number; startTime: string; endTime: string };

export type Course = {
  id: string;
  name: string;
  midterm: string;
  final: string;
  assignmentsSummary: string;
  weights: GradeWeights;
  weightsNeedsReview: boolean;
  meetings: ClassMeeting[];
  meetingsNeedsReview: boolean;
  // 아래 필드는 화면에 직접 노출/수정되지 않고 DB 저장 시에만 쓰인다.
  // (표시용 날짜 텍스트를 사용자가 자유 입력으로 고칠 수 있어, 원본 ISO 날짜를 따로 보존해둔다)
  midtermDateIso: string | null;
  finalDateIso: string | null;
  rawAssignments: { title: string; dueDate: string | null }[];
};
