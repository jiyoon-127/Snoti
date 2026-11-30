import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

export const scopes = [
  "calendar.calendarlist.readonly",
  "calendar.events.readonly",
  "calendar.app.created",
].map((s) => "https://www.googleapis.com/auth/" + s);
export const configured = () =>
  Boolean(
    process.env.GOOGLE_CALENDAR_CLIENT_ID &&
      process.env.GOOGLE_CALENDAR_CLIENT_SECRET &&
      process.env.GOOGLE_CALENDAR_REDIRECT_URI &&
      process.env.GOOGLE_CALENDAR_TOKEN_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
export function seal(value: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    Buffer.from(process.env.GOOGLE_CALENDAR_TOKEN_KEY!, "base64"),
    iv,
  );
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((x) => x.toString("base64url"))
    .join(".");
}
export function unseal(value: string, context: string) {
  const [iv, tag, data] = value
    .split(".")
    .map((s) => Buffer.from(s, "base64url"));
  const cipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(process.env.GOOGLE_CALENDAR_TOKEN_KEY!, "base64"),
    iv,
  );
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(data), cipher.final()]).toString("utf8");
}
export const nonce = () => randomBytes(32).toString("base64url");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export class GoogleError extends Error {
  constructor(readonly status: number) {
    super(
      status === 401
        ? "Google 계정을 다시 연결해주세요."
        : status === 429
          ? "Google 요청 한도에 도달했어요. 잠시 후 다시 시도해주세요."
          : "Google Calendar 요청에 실패했어요. 다시 시도해주세요.",
    );
  }
}
export async function token(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({
      ...params,
      client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET!,
    }),
  });
  if (!res.ok) throw new GoogleError(res.status === 400 ? 401 : res.status);
  return (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    scope: string;
    expires_in: number;
  };
}
export async function api<T>(
  access: string,
  path: string,
  method = "GET",
  body?: unknown,
  etag?: string,
): Promise<T> {
  const res = await fetch("https://www.googleapis.com/calendar/v3/" + path, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
      ...(etag ? { "If-Match": etag } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new GoogleError(res.status);
  return res.status === 204 ? (undefined as T) : res.json();
}
export async function pages<T>(
  access: string,
  path: string,
  params: Record<string, string>,
) {
  const items: T[] = [];
  let pageToken = "";
  do {
    const query = new URLSearchParams({
      ...params,
      ...(pageToken ? { pageToken } : {}),
    });
    const page = await api<{
      items?: T[];
      nextPageToken?: string;
      nextSyncToken?: string;
    }>(access, path + "?" + query);
    items.push(...(page.items ?? []));
    if (!page.nextPageToken) return { items, cursor: page.nextSyncToken };
    pageToken = page.nextPageToken;
  } while (pageToken);
  throw new Error("페이지 정보를 확인할 수 없어요.");
}
export type Calendar = {
  id: string;
  summary: string;
  primary?: boolean;
  accessRole: string;
  description?: string;
};
export const calendars = async (access: string) =>
  (
    await pages<Calendar>(access, "users/me/calendarList", {
      minAccessRole: "reader",
      fields: "items(id,summary,primary,accessRole,description),nextPageToken",
    })
  ).items;
export type GEvent = {
  id: string;
  status?: string;
  summary?: string;
  transparency?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
  iCalUID?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
};
export type Cached = {
  title: string;
  start: string;
  end: string;
  busy: boolean;
  uid?: string;
  allDay: boolean;
};
export function normalize(event: GEvent): Cached | undefined {
  if (event.status === "cancelled") return;
  // Preserve floating all-day dates in the Snoti calendar (KST). Timed events are instants.
  const instant = (v: GEvent["start"]) =>
    v?.date ? v.date + "T00:00:00+09:00" : v?.dateTime;
  const start = instant(event.start),
    end = instant(event.end);
  if (!start || !end || !(Date.parse(end) > Date.parse(start))) return;
  return {
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    title: (event.summary || "일정").slice(0, 300),
    busy:
      event.transparency !== "transparent" &&
      !event.attendees?.some(
        (person) => person.self && person.responseStatus === "declined",
      ),
    uid: event.iCalUID,
    allDay: Boolean(event.start?.date),
  };
}
