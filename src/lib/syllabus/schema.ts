import { z } from "zod";

export const SyllabusCourseSchema = z.object({
  courseName: z.string().describe("과목명 (한국어 원문 그대로)"),
  professor: z.string().nullable().describe("교수명. 문서에 없으면 null"),
  midtermDate: z
    .string()
    .nullable()
    .describe(
      "중간고사 날짜, ISO 8601(YYYY-MM-DD) 형식. 문서에 명시되지 않았거나 중간고사가 없으면 null"
    ),
  finalDate: z
    .string()
    .nullable()
    .describe("기말고사 날짜, ISO 8601(YYYY-MM-DD) 형식. 명시되지 않았으면 null"),
  assignments: z
    .array(
      z.object({
        title: z.string().describe("과제·퀴즈·발표 등의 이름"),
        dueDate: z
          .string()
          .nullable()
          .describe("마감일, ISO 8601(YYYY-MM-DD) 형식. 불명확하면 null"),
      })
    )
    .describe("과제, 퀴즈, 발표, 프로젝트 등 평가 요소 목록"),
  gradeWeights: z.object({
    midterm: z.number().min(0).max(100).describe("중간고사 반영 비율(%). 없으면 0"),
    final: z.number().min(0).max(100).describe("기말고사 반영 비율(%). 없으면 0"),
    assignment: z
      .number()
      .min(0)
      .max(100)
      .describe("과제·퀴즈·발표·프로젝트 등 마감이 있는 과제성 평가 항목의 합산 비율(%)"),
    other: z
      .number()
      .min(0)
      .max(100)
      .describe("출석·수업 참여 등 과제가 아닌 나머지 평가 항목의 합산 비율(%). 없으면 0"),
  }),
  weightsConfident: z
    .boolean()
    .describe(
      "평가 비율을 문서에서 명확한 숫자로 확인했으면 true, 추정했거나 문서에 없어 불확실하면 false"
    ),
  meetings: z
    .array(
      z.object({
        weekday: z.number().min(0).max(6).describe("요일. 0=일 1=월 ... 6=토"),
        startTime: z.string().describe("수업 시작 시각, HH:mm (24시간제)"),
        endTime: z.string().describe("수업 종료 시각, HH:mm (24시간제)"),
      })
    )
    .describe(
      "매주 반복되는 수업 시간. 강의계획서에 명시된 요일/시간만 포함, 불확실하면 빈 배열"
    ),
  meetingsConfident: z
    .boolean()
    .describe(
      "수업 시간을 문서에서 명확히 확인했으면 true, 추정했거나 못 찾았으면 false"
    ),
});

export type SyllabusCourse = z.infer<typeof SyllabusCourseSchema>;
