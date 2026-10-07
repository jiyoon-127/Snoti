import { Type, type Schema, type Part } from "@google/genai";
import { AI_MOCK_MODE, genAI, AI_MODEL } from "@/lib/gemini";
import { isAllowedImageMediaType } from "@/lib/syllabus/extract";
import { QuickTaskSchema, type QuickTask } from "@/lib/quickadd/schema";
import { pickMockQuickTask } from "@/lib/quickadd/mockData";
import { todayDateOnly } from "@/lib/scheduling/format";

// 매 요청마다 "오늘 날짜"가 달라질 수 있으니 시스템 프롬프트를 함수 안에서 동적으로 만든다.
function buildSystemPrompt(): string {
  return `당신은 한국 대학생이 음성/사진/텍스트로 빠르게 입력한 할 일을 분석해 구조화하는 도우미입니다.
오늘 날짜는 ${todayDateOnly()}입니다. "다음 주 화요일", "이번 주 금요일까지" 같은 상대적 날짜 표현은 반드시 이 날짜를 기준으로 실제 날짜로 계산하세요.

규칙:
- dueAt은 반드시 ISO 8601 datetime(YYYY-MM-DDTHH:mm:ss) 형식으로 쓰세요. 시간이 언급되지 않았다면 23:59:00으로 설정하세요.
- 과목명이 언급되면 courseNameGuess에 그대로 적으세요. 서버에서 사용자가 등록한 과목 이름과 대조합니다.
- 마감일이나 시간 정보가 전혀 없으면 dueAt은 null로 남기세요. 추측해서 지어내지 마세요.`;
}

// Gemini의 responseSchema는 Zod가 아니라 이 OpenAPI 서브셋 형식을 따로 받는다 —
// QuickTaskSchema(zod)와 필드가 정확히 같은 모양으로 손으로 맞춰뒀다.
const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "할 일 제목 (간결하게)" },
    category: {
      type: Type.STRING,
      format: "enum",
      enum: ["course", "club", "appointment", "other"],
      description:
        "course=과목 관련 과제, club=동아리/학회 활동, appointment=약속/개인 일정, other=그 외",
    },
    courseNameGuess: {
      type: Type.STRING,
      nullable: true,
      description: "과목명으로 추정되면 채움, 아니면 null",
    },
    dueAt: {
      type: Type.STRING,
      nullable: true,
      description:
        "ISO 8601 datetime(YYYY-MM-DDTHH:mm:ss). 시간 언급 없으면 그날 23:59로. 마감일 언급이 전혀 없으면 null",
    },
    estimatedMinutes: {
      type: Type.NUMBER,
      nullable: true,
      description: "작업에 필요한 예상 시간(분). 언급 없으면 null",
    },
    prefersSplit: {
      type: Type.BOOLEAN,
      description: "사용자가 나눠서 하고 싶다고 명시했으면 true, 아니면 false",
    },
  },
  required: ["title", "category", "courseNameGuess", "dueAt", "estimatedMinutes", "prefersSplit"],
};

export async function extractQuickTask(
  input: { text: string } | { images: { base64: string; mediaType: string }[] }
): Promise<QuickTask> {
  if (AI_MOCK_MODE) {
    return pickMockQuickTask();
  }

  let parts: Part[];

  if ("text" in input) {
    parts = [{ text: input.text }];
  } else {
    for (const image of input.images) {
      if (!isAllowedImageMediaType(image.mediaType)) {
        throw new Error(`지원하지 않는 이미지 형식이에요: ${image.mediaType}`);
      }
    }
    // 같은 할 일에 대한 사진 여러 장(예: 칠판 앞/뒤, 공지 여러 페이지)일 수 있어서
    // 전부 한 요청에 같이 넣어 하나의 결과로 합쳐서 추출한다.
    parts = [
      ...input.images.map((image) => ({
        inlineData: { mimeType: image.mediaType, data: image.base64 },
      })),
      {
        text:
          input.images.length > 1
            ? "이 사진들은 모두 같은 할 일/과제에 대한 것입니다. 속 내용을 종합해서 정보를 추출해주세요."
            : "이 사진 속 할 일/과제 정보를 추출해주세요.",
      },
    ];
  }

  const response = await genAI.models.generateContent({
    model: AI_MODEL,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: buildSystemPrompt(),
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("입력 내용을 분석하지 못했어요.");
  }

  const parsed = QuickTaskSchema.safeParse(JSON.parse(text));
  if (!parsed.success) {
    throw new Error("입력 내용을 분석하지 못했어요.");
  }

  return parsed.data;
}
