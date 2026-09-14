import { GoogleGenAI } from "@google/genai";

// 서버 전용 모듈 — API 라우트에서만 import한다 (GEMINI_API_KEY는 클라이언트에 노출되면 안 됨)
export const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// 무료 티어가 있는 모델 — https://ai.google.dev/pricing 참고 (요청 수/분당 제한이 있음).
export const AI_MODEL = "gemini-3.6-flash";

// .env.local에 MOCK_AI=false 를 넣기 전까지는 기본적으로 목(mock) 모드로 동작한다.
// 목 모드에서는 Gemini API를 실제로 호출하지 않아 비용/요청 한도가 안 든다.
// 실제로 쓸 준비가 되면(.env.local에 GEMINI_API_KEY도 추가한 뒤) MOCK_AI=false로 바꾸면 된다.
export const AI_MOCK_MODE = process.env.MOCK_AI !== "false";

if (AI_MOCK_MODE) {
  // 서버 콘솔에서 바로 보이도록 — "왜 API 호출 로그가 안 보이지?"로 헷갈리지 않게
  console.log(
    "[Snoti] AI_MOCK_MODE 켜짐 — Gemini API를 호출하지 않고 미리 정해둔 가짜 결과를 반환합니다. " +
      "실제로 호출하려면 .env.local에 GEMINI_API_KEY를 추가하고 MOCK_AI=false 를 넣으세요."
  );
}
