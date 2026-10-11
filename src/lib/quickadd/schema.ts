import { z } from "zod";

export const QuickTaskSchema = z.object({
  title: z.string().describe("할 일 제목 (간결하게)"),
  category: z
    .enum(["course", "club", "appointment", "other"])
    .describe(
      "course=과목 관련 과제, club=동아리/학회 활동, appointment=약속/개인 일정, other=그 외"
    ),
  courseNameGuess: z
    .string()
    .nullable()
    .describe("과목명으로 추정되면 채움, 아니면 null"),
  dueAt: z
    .string()
    .nullable()
    .describe(
      "ISO 8601 datetime(YYYY-MM-DDTHH:mm:ss). 시간 언급 없으면 그날 23:59로. 마감일 언급이 전혀 없으면 null"
    ),
  estimatedMinutes: z
    .number()
    .nullable()
    .describe("작업에 필요한 예상 시간(분). 언급 없으면 null"),
  prefersSplit: z
    .boolean()
    .describe("사용자가 나눠서 하고 싶다고 명시했으면 true, 아니면 false"),
});

export type QuickTask = z.infer<typeof QuickTaskSchema>;

export const StudyFeedbackSchema = z.object({
  courseId: z.string().uuid().nullable(),
  action: z.enum(["increase", "decrease", "maintain"]),
  intensity: z.number().min(0.25).max(2),
  date: z.iso.date().nullable(),
});
