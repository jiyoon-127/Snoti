import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type Anthropic from "@anthropic-ai/sdk";
import { AI_MOCK_MODE, anthropic, AI_MODEL } from "@/lib/anthropic";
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

export async function extractQuickTask(
  input: { text: string } | { base64: string; mediaType: string }
): Promise<QuickTask> {
  if (AI_MOCK_MODE) {
    return pickMockQuickTask();
  }

  let contentBlocks: Anthropic.ContentBlockParam[];

  if ("text" in input) {
    contentBlocks = [{ type: "text", text: input.text }];
  } else {
    if (!isAllowedImageMediaType(input.mediaType)) {
      throw new Error(`지원하지 않는 이미지 형식이에요: ${input.mediaType}`);
    }
    contentBlocks = [
      {
        type: "image",
        source: { type: "base64", media_type: input.mediaType, data: input.base64 },
      },
      { type: "text", text: "이 사진 속 할 일/과제 정보를 추출해주세요." },
    ];
  }

  const response = await anthropic.messages.parse({
    model: AI_MODEL,
    max_tokens: 1024,
    system: buildSystemPrompt(),
    messages: [{ role: "user", content: contentBlocks }],
    output_config: {
      format: zodOutputFormat(QuickTaskSchema),
    },
  });

  if (!response.parsed_output) {
    throw new Error("입력 내용을 분석하지 못했어요.");
  }

  return response.parsed_output;
}
