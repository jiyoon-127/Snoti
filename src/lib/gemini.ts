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

// Gemini가 붐비거나(503) 무료 요금제 한도에 걸리면(429) 바로 실패한다. 무료 요금제 한도는 모델마다 따로고
// (2026-11 측정: gemini-3.5-flash는 하루 20회), 혼잡할 때는 응답에 90초가 걸리기도 했다. 그래서 같은 모델을
// 다시 부르는 대신 시간 제한을 두고 다른 모델로 넘어간다. 대체 모델은 실제 호출로 응답을 확인한 것들이다 —
// gemini-2.5-flash처럼 목록에 있어도 새 사용자에게는 막힌(404) 모델이 있다.
const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const RETRY_DELAY_MS = 500;
// 빠른 입력 기본값 — 라우트 제한 시간(35초) 안에 세 모델을 다 시도할 수 있게 잡았다. Gemini가 받는 최소값은 10초다.
const DEFAULT_ATTEMPT_TIMEOUTS_MS = [12000, 10000, 10000];
// 504(DEADLINE_EXCEEDED)는 Gemini 쪽 시간 초과 — 사진 분석에서 자주 나서(2026-12-02 시간표 읽기) 다른 모델로 넘어간다.
const RETRYABLE_STATUS_CODES = [404, 429, 500, 503, 504];

function isRetryableGeminiError(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status;
  if (typeof status === "number") return RETRYABLE_STATUS_CODES.includes(status);
  const name = (error as { name?: unknown })?.name;
  if (name === "AbortError" || name === "TimeoutError") return true;
  const message = error instanceof Error ? error.message : "";
  return /RESOURCE_EXHAUSTED|UNAVAILABLE|NOT_FOUND|DEADLINE_EXCEEDED|aborted|timed? ?out|"code":(404|429|500|503|504)/i.test(message);
}

export async function generateContentWithRetry(
  params: Parameters<typeof genAI.models.generateContent>[0],
  attemptTimeoutsMs: number[] = DEFAULT_ATTEMPT_TIMEOUTS_MS
): ReturnType<typeof genAI.models.generateContent> {
  // 넘긴 시간 목록의 개수만큼만 시도한다(기본 3개 = 기본 모델 + 대체 모델 2개). 강의계획서의
  // "틀린 부분만 다시 묻기"처럼 남은 시간이 짧을 때는 시간을 하나만 넘겨 한 번만 시도한다.
  const models = [params.model, ...FALLBACK_MODELS.filter((model) => model !== params.model)].slice(
    0,
    Math.max(1, attemptTimeoutsMs.length)
  );
  let lastError: unknown;
  for (const [index, model] of models.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    try {
      const timeout = attemptTimeoutsMs[index] ?? attemptTimeoutsMs[attemptTimeoutsMs.length - 1];
      const response = await genAI.models.generateContent({
        ...params,
        model,
        config: { ...params.config, httpOptions: { ...params.config?.httpOptions, timeout } },
      });
      if (index > 0) console.warn(`[Snoti] 대체 모델 ${model}로 응답했어요`);
      return response;
    } catch (error) {
      if (!isRetryableGeminiError(error)) throw error;
      lastError = error;
      console.warn(`[Snoti] ${model} 호출 실패 (${(error as { status?: unknown })?.status ?? "시간 초과"})`);
    }
  }
  throw lastError;
}

if (AI_MOCK_MODE) {
  // 서버 콘솔에서 바로 보이도록 — "왜 API 호출 로그가 안 보이지?"로 헷갈리지 않게
  console.log(
    "[Snoti] AI_MOCK_MODE 켜짐 — Gemini API를 호출하지 않고 미리 정해둔 가짜 결과를 반환합니다. " +
      "실제로 호출하려면 .env.local의 MOCK_AI=true 를 지우세요."
  );
}
