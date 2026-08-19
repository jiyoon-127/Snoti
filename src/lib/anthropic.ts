import Anthropic from "@anthropic-ai/sdk";

// 서버 전용 모듈 — API 라우트에서만 import한다 (ANTHROPIC_API_KEY는 클라이언트에 노출되면 안 됨)
export const anthropic = new Anthropic();

export const SYLLABUS_MODEL = "claude-opus-5";
