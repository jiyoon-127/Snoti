import { createClient } from "@/lib/supabase/client";

// 참가자 화면에서 난 오류를 client_errors 표에 남긴다(0040) — 팀이 /admin/errors에서 모아 본다.
// 개인정보를 남기지 않도록: 사용자가 입력한 내용은 절대 넘기지 말고(호출하는 쪽 책임), 오류 문장에서
// 이메일처럼 보이는 부분은 지우고, 화면 주소는 ?뒤를 잘라 경로만, 기기는 "iPhone Safari" 수준만 남긴다.
// 기록이 실패해도 앱 동작에는 아무 영향이 없게 모든 실패를 조용히 삼킨다.
const MAX_MESSAGE_LENGTH = 300;
// 같은 오류가 반복해서 터질 때(예: 매 초 실패하는 요청) 표가 도배되지 않게 막는 장치.
const SAME_ERROR_COOLDOWN_MS = 30 * 1000;
const MAX_REPORTS_PER_PAGE_LOAD = 20;

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export function sanitizeErrorMessage(raw: unknown): string {
  const text =
    raw instanceof Error ? raw.message : typeof raw === "string" ? raw : (() => {
      try {
        return JSON.stringify(raw);
      } catch {
        return String(raw);
      }
    })();
  const cleaned = (text || "알 수 없는 오류").replace(EMAIL_PATTERN, "[이메일]").replace(/\s+/g, " ").trim();
  return cleaned.length > MAX_MESSAGE_LENGTH ? `${cleaned.slice(0, MAX_MESSAGE_LENGTH - 1)}…` : cleaned;
}

// 브라우저 정보(User-Agent) 전체는 기기를 특정하는 데 쓰일 수 있어서, 문제 재현에 필요한 정도
// (어떤 기기의 어떤 브라우저)만 뽑는다.
export function summarizeDevice(userAgent: string): string {
  const os = /iPhone|iPad|iPod/.test(userAgent)
    ? "iPhone"
    : /Android/.test(userAgent)
      ? "Android"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(userAgent)
          ? "Mac"
          : "기타";
  const browser = /SamsungBrowser/.test(userAgent)
    ? "Samsung Internet"
    : /KAKAOTALK/i.test(userAgent)
      ? "KakaoTalk"
      : /Edg\//.test(userAgent)
        ? "Edge"
        : /CriOS|Chrome\//.test(userAgent)
          ? "Chrome"
          : /FxiOS|Firefox\//.test(userAgent)
            ? "Firefox"
            : /Safari\//.test(userAgent)
              ? "Safari"
              : "기타";
  return `${os} ${browser}`;
}

const lastReportedAt = new Map<string, number>();
let reportCount = 0;

export function reportClientError(source: string, error: unknown): void {
  if (typeof window === "undefined") return;
  try {
    const message = sanitizeErrorMessage(error);
    const page = window.location.pathname.slice(0, 200);
    const key = `${source}|${page}|${message}`;
    const now = Date.now();
    if (reportCount >= MAX_REPORTS_PER_PAGE_LOAD) return;
    if (now - (lastReportedAt.get(key) ?? 0) < SAME_ERROR_COOLDOWN_MS) return;
    lastReportedAt.set(key, now);
    reportCount += 1;

    createClient()
      .from("client_errors")
      .insert({ source: source.slice(0, 40), message, page, device: summarizeDevice(navigator.userAgent) })
      .then(
        () => {},
        () => {}
      );
  } catch {
    // 오류 기록 자체가 실패해도 무시한다.
  }
}
