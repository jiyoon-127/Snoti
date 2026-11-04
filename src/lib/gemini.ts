import { GoogleGenAI } from "@google/genai";

// 서버 전용 모듈 — API 라우트에서만 import한다 (GEMINI_API_KEY는 클라이언트에 노출되면 안 됨)
export const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// 무료 티어가 있는 모델 — https://ai.google.dev/pricing 참고 (요청 수/분당 제한이 있음).
export const AI_MODEL = "gemini-3.6-flash";

// 개발 중에 비용 없이 화면만 볼 때 .env.local에 MOCK_AI=true 를 넣으면 목(mock) 모드로 동작한다 — Gemini를
// 호출하지 않고 미리 정해둔 가짜 결과("심리학 발표 준비" 등)를 돌려준다.
// 예전엔 값이 없으면 목 모드였는데, 그러면 환경변수 하나가 빠졌을 때 실제 사용자에게 가짜 일정이 저장된다.
// 그래서 명시적으로 켤 때만 동작한다 — 설정이 빠지면 가짜 데이터 대신 오류가 난다.
export const AI_MOCK_MODE = process.env.MOCK_AI === "true";

// Gemini가 잠깐 붐비거나(503) 무료 요금제의 분당 호출 한도에 걸리면(429) 바로 실패하는데,
// 대부분 1~2초 뒤에 다시 하면 된다 — 사용자에게 "AI가 바빠요"를 보여주기 전에 한 번만 조용히
// 다시 시도한다. 여러 번 반복하면 라우트 제한 시간(maxDuration)을 넘길 수 있어서 한 번만.
const RETRY_DELAY_MS = 1500;
const RETRYABLE_STATUS_CODES = [429, 500, 503];

function isRetryableGeminiError(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status;
  if (typeof status === "number") return RETRYABLE_STATUS_CODES.includes(status);
  const message = error instanceof Error ? error.message : "";
  return /RESOURCE_EXHAUSTED|UNAVAILABLE|"code":(429|500|503)/.test(message);
}

export async function generateContentWithRetry(
  params: Parameters<typeof genAI.models.generateContent>[0]
): ReturnType<typeof genAI.models.generateContent> {
  try {
    return await genAI.models.generateContent(params);
  } catch (error) {
    if (!isRetryableGeminiError(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return genAI.models.generateContent(params);
  }
}

if (AI_MOCK_MODE) {
  // 서버 콘솔에서 바로 보이도록 — "왜 API 호출 로그가 안 보이지?"로 헷갈리지 않게
  console.log(
    "[Snoti] AI_MOCK_MODE 켜짐 — Gemini API를 호출하지 않고 미리 정해둔 가짜 결과를 반환합니다. " +
      "실제로 호출하려면 .env.local의 MOCK_AI=true 를 지우세요."
  );
}
