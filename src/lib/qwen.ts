// 서버 전용 모듈 — Qwen(OpenAI 호환, 융인 서버)을 순수 텍스트 AI 분석에 쓴다. 이 서버는
// 이미지/PDF를 전혀 못 받는 text-only 서버라서, 사진이 섞인 입력(강의계획서 사진·PDF, 빠른
// 추가 사진)은 그대로 Gemini(gemini.ts)를 쓰고, 텍스트만 들어오는 경로(빠른 추가 텍스트,
// 학습 피드백 문구)만 여기를 거친다. 또한 Gemini의 responseSchema 같은 "JSON 형식 강제" 기능이
// 없어서(확인해보니 response_format 자체를 거부함), 프롬프트로 "JSON만 출력해라" 부탁하고
// 응답을 그대로 Zod로 검증하는 방식을 쓴다.
const QWEN_BASE_URL = process.env.QWEN_BASE_URL;
const QWEN_API_KEY = process.env.QWEN_API_KEY;
export const QWEN_MODEL = process.env.QWEN_MODEL ?? "Qwen3.8-Flash-Next-NVFP4";

export async function generateQwenJson(systemPrompt: string, userText: string): Promise<string> {
  const response = await fetch(`${QWEN_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${QWEN_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: QWEN_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userText },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`Qwen API 호출에 실패했어요 (${response.status})`);
  }

  const data = await response.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Qwen 응답에서 결과를 찾지 못했어요.");
  }

  // 가끔 ```json ... ``` 코드블록으로 감싸서 줄 때가 있어 벗겨낸다.
  return content
    .trim()
    .replace(/^```(?:json)?\n?/, "")
    .replace(/```$/, "")
    .trim();
}
