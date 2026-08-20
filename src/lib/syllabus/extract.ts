import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type Anthropic from "@anthropic-ai/sdk";
import { AI_MOCK_MODE, anthropic, SYLLABUS_MODEL } from "@/lib/anthropic";
import { SyllabusCourseSchema, type SyllabusCourse } from "@/lib/syllabus/schema";
import { pickMockSyllabusCourse } from "@/lib/syllabus/mockData";

const SYSTEM_PROMPT = `당신은 한국 대학교 강의계획서(Syllabus)에서 구조화된 정보를 추출하는 도우미입니다.
주어진 문서(PDF 또는 사진)를 읽고 과목명, 교수명, 중간/기말고사 날짜, 과제 목록, 평가 비율, 수업 요일과 시간을 추출하세요.

규칙:
- 날짜는 반드시 ISO 8601(YYYY-MM-DD) 형식으로 변환하세요. 연도가 명시되지 않았다면 문서에 적힌 학기(예: "2026년 1학기", "2026-1")를 기준으로 추정하세요.
- 수업 요일과 시작/종료 시각도 문서에서 찾아 meetings에 채우세요. 한 과목이 주 여러 회 수업이면 meetings 배열에 각각 넣으세요.
- 문서에 없거나 불확실한 정보는 추측해서 지어내지 말고 null, 0, 또는 빈 배열로 표시하고, 해당 confident 필드를 false로 설정하세요.
- 평가 비율의 세 항목(중간/기말/기타)의 합이 100을 넘지 않도록 하세요.
- 이 문서가 강의계획서가 아니거나 내용을 거의 읽을 수 없다면, courseName에 "확인 필요"라고 쓰고 나머지 필드는 비워두거나 0/빈 배열로 채우고 weightsConfident와 meetingsConfident는 false로 설정하세요.`;

export const ALLOWED_IMAGE_MEDIA_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
] as const;

type AllowedImageMediaType = (typeof ALLOWED_IMAGE_MEDIA_TYPES)[number];

function isAllowedImageMediaType(value: string): value is AllowedImageMediaType {
  return (ALLOWED_IMAGE_MEDIA_TYPES as readonly string[]).includes(value);
}

export async function extractSyllabusCourse({
  base64,
  mediaType,
}: {
  base64: string;
  mediaType: string;
}): Promise<SyllabusCourse> {
  if (AI_MOCK_MODE) {
    return pickMockSyllabusCourse();
  }

  let documentBlock: Anthropic.ContentBlockParam;

  if (mediaType === "application/pdf") {
    documentBlock = {
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: base64 },
    };
  } else if (isAllowedImageMediaType(mediaType)) {
    documentBlock = {
      type: "image",
      source: { type: "base64", media_type: mediaType, data: base64 },
    };
  } else {
    throw new Error(`지원하지 않는 파일 형식이에요: ${mediaType}`);
  }

  const response = await anthropic.messages.parse({
    model: SYLLABUS_MODEL,
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          documentBlock,
          { type: "text", text: "이 강의계획서에서 정보를 추출해주세요." },
        ],
      },
    ],
    output_config: {
      format: zodOutputFormat(SyllabusCourseSchema),
    },
  });

  if (!response.parsed_output) {
    throw new Error("강의계획서 정보를 추출하지 못했어요.");
  }

  return response.parsed_output;
}
