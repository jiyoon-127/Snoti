import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { AI_MOCK_MODE, AI_MODEL, generateContentWithRetry } from "@/lib/gemini";

// 시간표 캡처(에브리타임 등) 한 장에서 과목별 수업 시간을 읽는다 — /semester/timetable.
// KLMS에서 가져와 이름만 있는 과목, 또는 아직 등록 안 한 과목의 수업 시간을 한 번에 채우려고 만들었다.
// 과목 이름과 요일·시각만 뽑는다(강의실·교수명 등은 쓰지 않는다).
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
// 사진 분석은 빠른 입력 기본값(12초)으로는 자주 시간 초과(504)가 나서 강의계획서와 같은 시간을 준다(라우트 제한 60초 안).
const ATTEMPT_TIMEOUTS_MS = [28000, 14000, 14000];

const TimetableMeetingSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startTime: z.string().regex(TIME_PATTERN),
    endTime: z.string().regex(TIME_PATTERN),
  })
  .refine((meeting) => meeting.startTime < meeting.endTime);

// 과목 하나·수업 칸 하나를 잘못 읽어도 그것만 버린다(나머지 결과까지 통째로 버리지 않게).
const TimetableSchema = z.object({ courses: z.array(z.unknown()) });
const TimetableCourseSchema = z.object({
  name: z.string().trim().min(1),
  meetings: z.array(z.unknown()),
});

export type TimetableMeeting = z.infer<typeof TimetableMeetingSchema>;
export type TimetableCourse = { name: string; meetings: TimetableMeeting[] };

const SYSTEM_PROMPT = `당신은 한국 대학생의 주간 시간표 사진(에브리타임, 학교 포털 시간표 캡처 등)을 읽어 과목별 수업 시간을 구조화하는 도우미입니다.

규칙:
- 시간표에 있는 과목마다 하나씩 courses에 넣으세요. 같은 과목이 여러 요일에 있으면 한 과목의 meetings에 모두 넣으세요.
- name은 시간표에 적힌 과목명을 그대로 쓰세요(강의실, 교수명, 분반 표시는 빼세요).
- weekday는 0=일, 1=월, 2=화, 3=수, 4=목, 5=금, 6=토입니다.
- startTime, endTime은 24시간제 HH:mm입니다. 칸의 위치와 시간 눈금을 보고 읽되, 칸 안에 시각이 적혀 있으면 그걸 우선하세요.
- 시간표가 아니거나 읽을 수 없으면 courses를 빈 배열로 두세요. 지어내지 마세요.`;

const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    courses: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          meetings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                weekday: { type: Type.INTEGER },
                startTime: { type: Type.STRING },
                endTime: { type: Type.STRING },
              },
              required: ["weekday", "startTime", "endTime"],
            },
          },
        },
        required: ["name", "meetings"],
      },
    },
  },
  required: ["courses"],
};

const MOCK_TIMETABLE: TimetableCourse[] = [
  {
    name: "자료구조",
    meetings: [
      { weekday: 1, startTime: "10:30", endTime: "11:45" },
      { weekday: 3, startTime: "10:30", endTime: "11:45" },
    ],
  },
  { name: "운영체제", meetings: [{ weekday: 2, startTime: "13:00", endTime: "14:15" }] },
];

// AI가 돌려준 원본을 검사해서, 잘못 읽은 칸은 빼고 수업 시간이 하나도 없는 과목도 뺀다.
export function cleanTimetable(raw: unknown): TimetableCourse[] {
  const parsed = TimetableSchema.safeParse(raw);
  if (!parsed.success) return [];
  return parsed.data.courses
    .flatMap((raw) => {
      const course = TimetableCourseSchema.safeParse(raw);
      return course.success ? [course.data] : [];
    })
    .map((course) => ({
      name: course.name,
      meetings: course.meetings.flatMap((meeting) => {
        const result = TimetableMeetingSchema.safeParse(meeting);
        return result.success ? [result.data] : [];
      }),
    }))
    .filter((course) => course.meetings.length > 0);
}

export async function extractTimetable(image: { base64: string; mediaType: string }): Promise<TimetableCourse[]> {
  if (AI_MOCK_MODE) return MOCK_TIMETABLE;

  const response = await generateContentWithRetry({
    model: AI_MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: image.mediaType, data: image.base64 } },
          { text: "이 시간표에서 과목별 수업 요일과 시간을 추출해주세요." },
        ],
      },
    ],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  }, ATTEMPT_TIMEOUTS_MS);
  if (!response.text) throw new Error("시간표를 읽지 못했어요.");
  try {
    return cleanTimetable(JSON.parse(response.text));
  } catch {
    throw new Error("시간표를 읽지 못했어요.");
  }
}
