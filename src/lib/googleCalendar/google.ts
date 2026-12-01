import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// 구글 캘린더로 바로 보내기(0053) — 구글과 주고받는 부분. 토큰 암호화는 팀원 브랜치
// (feature/google-calendar-sync)의 방식(AES-256-GCM)을 그대로 따른다.
//
// 필요한 환경변수(Vercel): GOOGLE_CALENDAR_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET,
// GOOGLE_CALENDAR_TOKEN_KEY(32바이트 난수의 base64). 셋 중 하나라도 없으면 이 기능은 꺼져 있다.
export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
export const CALLBACK_PATH = "/api/calendar/google/callback";
// 연결 시작~돌아오기 사이에 같은 사람인지 확인하는 무작위 값(state)을 담는 쿠키
export const GOOGLE_STATE_COOKIE = "snoti_gcal_state";

export function isGoogleCalendarConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CALENDAR_CLIENT_ID &&
      process.env.GOOGLE_CALENDAR_CLIENT_SECRET &&
      process.env.GOOGLE_CALENDAR_TOKEN_KEY
  );
}

function tokenKey(): Buffer {
  return Buffer.from(process.env.GOOGLE_CALENDAR_TOKEN_KEY!, "base64");
}

// context(사용자 ID)를 함께 묶어 암호화해서, 다른 사람 행에 옮겨 붙인 토큰은 풀리지 않는다.
export function sealToken(value: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url")).join(".");
}

export function unsealToken(sealed: string, context: string): string {
  const [iv, tag, data] = sealed.split(".").map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", tokenKey(), iv);
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function googleAuthUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_CALENDAR_SCOPE,
    // refresh token을 받아야 사용자가 앱을 닫아도 5분마다 보낼 수 있다.
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

// 구글이 연결을 거부함(권한 취소, 테스트 모드 7일 만료 등) — 다시 연결해야 한다.
export class GoogleReconnectError extends Error {}

async function requestToken(params: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({
      ...params,
      client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET!,
    }),
  });
  if (response.status === 400 || response.status === 401) throw new GoogleReconnectError("Google 연결이 끊겼어요.");
  if (!response.ok) throw new Error(`Google 토큰 요청 실패 (${response.status})`);
  return (await response.json()) as { access_token: string; refresh_token?: string; scope?: string };
}

export function exchangeCode(code: string, redirectUri: string) {
  return requestToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
}

export async function refreshAccessToken(refreshToken: string): Promise<string> {
  return (await requestToken({ grant_type: "refresh_token", refresh_token: refreshToken })).access_token;
}

export async function revokeToken(token: string): Promise<void> {
  await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ token }),
  }).catch(() => {});
}

// 구글 캘린더 API — 실패해도 throw하지 않고 상태 코드를 돌려준다(412·404 등을 호출하는 쪽에서 판단).
export async function calendarApi<T = unknown>(
  accessToken: string,
  path: string,
  options: { method?: string; body?: unknown; ifMatch?: string } = {}
): Promise<{ status: number; data: T | null }> {
  const response = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
    method: options.method ?? "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(options.ifMatch ? { "If-Match": options.ifMatch } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, data: text ? (JSON.parse(text) as T) : null };
}

export async function createSnotiCalendar(accessToken: string): Promise<string> {
  const { status, data } = await calendarApi<{ id: string }>(accessToken, "calendars", {
    method: "POST",
    body: {
      summary: "Snoti",
      description: "Snoti 앱의 일정이 자동으로 들어오는 캘린더예요. 일정은 Snoti 앱에서 고쳐주세요.",
      timeZone: "Asia/Seoul",
    },
  });
  if (status !== 200 || !data) throw new Error(`Google 캘린더를 만들지 못했어요 (${status})`);
  return data.id;
}
