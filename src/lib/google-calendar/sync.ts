import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import {
  api,
  calendars,
  configured,
  GoogleError,
  hash,
  normalize,
  pages,
  seal,
  token,
  unseal,
  type Cached,
  type GEvent,
} from "./google";

type Source = {
  id: string;
  window: string;
  cursor?: string;
  events: Record<string, Cached>;
};
type Receipt = {
  etag: string;
  fingerprint: string;
  title: string;
  start: string;
  end: string;
};
type Binding = {
  target?: string;
  skipped?: string[];
  conflicts?: Record<string, string>;
  pending?: { blockId: string; fingerprint: string; operation: string };
  creating?: string;
  receipts: Record<string, Receipt>;
};
type State = {
  account?: string;
  credentials?: string;
  sources?: Source[];
  bindings?: Record<string, Binding>;
  synced?: string;
  problem?: string;
};
type Projection = {
  id: string;
  title: string;
  start: string;
  end: string;
  busy: boolean;
};
type Credentials = { refresh: string; access: string; until: number };
const DAY = 86400000;
export async function status(user: string) {
  if (!configured()) return { configured: false, connected: false };
  const { data, error } = await createAdminClient()
    .from("google_calendar_links")
    .select("state")
    .eq("user_id", user)
    .maybeSingle();
  if (error) throw new Error("Google Calendar DB 설정을 확인해주세요.");
  const state = (data?.state ?? {}) as State;
  return {
    configured: true,
    connected: Boolean(state.credentials),
    account: state.account,
    selected: state.sources?.map((s) => s.id) ?? [],
    synced: state.synced,
    problem: state.problem,
    conflicts: state.account
      ? state.bindings?.[hash(state.account)]?.conflicts
      : undefined,
  };
}

export async function locked<T>(
  user: string,
  create: boolean,
  work: (ctx: Context) => Promise<T>,
) {
  const db = createAdminClient();
  if (create) {
    const { error } = await db
      .from("google_calendar_links")
      .upsert(
        { user_id: user },
        { ignoreDuplicates: true, onConflict: "user_id" },
      );
    if (error) throw new Error("Google Calendar DB를 준비해주세요.");
  }
  const lease = randomUUID();
  const { data, error } = await db
    .from("google_calendar_links")
    .update({ lease, lease_until: new Date(Date.now() + 180000).toISOString() })
    .eq("user_id", user)
    .or("lease.is.null,lease_until.lt." + new Date().toISOString())
    .select("state")
    .maybeSingle();
  if (error || !data)
    throw new Error(
      "다른 동기화가 진행 중이거나 연결이 없어요. 잠시 후 다시 시도해주세요.",
    );
  const ctx = new Context(user, data.state as State, lease);
  try {
    return await work(ctx);
  } catch (err) {
    ctx.state.problem =
      err instanceof GoogleError
        ? err.message
        : "마지막 작업을 마치지 못했어요. 다시 시도해주세요.";
    // Only amend the last durable checkpoint. In-memory cursors may be ahead of the projection.
    const saved = await db
      .from("google_calendar_links")
      .select("state")
      .eq("user_id", user)
      .eq("lease", lease)
      .maybeSingle();
    if (saved.data)
      await db
        .from("google_calendar_links")
        .update({
          state: {
            ...(saved.data.state as State),
            problem: ctx.state.problem,
          } as Json,
        })
        .eq("user_id", user)
        .eq("lease", lease);
    throw err;
  } finally {
    await db
      .from("google_calendar_links")
      .update({ lease: null, lease_until: null })
      .eq("user_id", user)
      .eq("lease", lease);
  }
}
export class Context {
  constructor(
    readonly user: string,
    readonly state: State,
    readonly lease: string,
  ) {}
  get binding() {
    return ((this.state.bindings ??= {})[hash(this.state.account!)] ??= {
      receipts: {},
    });
  }
  async save(rows?: Projection[]) {
    const { error } = await createAdminClient().rpc(
      "google_calendar_checkpoint",
      {
        p_user: this.user,
        p_lease: this.lease,
        p_state: JSON.parse(JSON.stringify(this.state)),
        ...(rows ? { p_rows: rows } : {}),
      },
    );
    if (error) throw new Error("동기화 상태를 저장하지 못했어요.");
  }
  setCredentials(credentials: Credentials) {
    this.state.credentials = seal(JSON.stringify(credentials), this.user);
  }
  async access() {
    if (!this.state.credentials) throw new GoogleError(401);
    const c = JSON.parse(
      unseal(this.state.credentials, this.user),
    ) as Credentials;
    if (Date.now() + 60000 < c.until) return c.access;
    const fresh = await token({
      grant_type: "refresh_token",
      refresh_token: c.refresh,
    });
    this.setCredentials({
      refresh: fresh.refresh_token ?? c.refresh,
      access: fresh.access_token,
      until: Date.now() + fresh.expires_in * 1000,
    });
    await this.save();
    return fresh.access_token;
  }
  async target(access: string) {
    if (this.binding.target) return this.binding.target;
    if (this.binding.creating) {
      const matches = (await calendars(access)).filter(
        (c) =>
          !c.primary &&
          c.accessRole === "owner" &&
          c.description === this.binding.creating,
      );
      if (matches.length !== 1)
        throw new Error(
          "전용 캘린더 생성 결과를 확인해야 해요. 관리자에게 문의해주세요.",
        );
      this.binding.target = matches[0].id;
      delete this.binding.creating;
      await this.save();
      return matches[0].id;
    }
    this.binding.creating = "Snoti Calendar " + randomUUID();
    await this.save();
    const result = await api<{ id: string }>(access, "calendars", "POST", {
      summary: "Snoti",
      timeZone: "Asia/Seoul",
      description: this.binding.creating,
    }).catch(async (err) => {
      if (
        err instanceof GoogleError &&
        [400, 401, 403, 429].includes(err.status)
      ) {
        delete this.binding.creating;
        await this.save();
      }
      throw err;
    });
    this.binding.target = result.id;
    delete this.binding.creating;
    await this.save();
    return result.id;
  }
  async sync(selected?: string[]) {
    const access = await this.access();
    const target = await this.target(access);
    if (selected) {
      const list = await calendars(access);
      const ids = [...new Set(selected)];
      if (ids.some((id) => id === target || !list.some((c) => c.id === id)))
        throw new Error("캘린더 선택을 확인해주세요.");
      this.state.sources = ids.map(
        (id) =>
          this.state.sources?.find((s) => s.id === id) ?? {
            id,
            window: "",
            events: {},
          },
      );
    }
    const now = new Date(),
      month = now.toISOString().slice(0, 7);
    const from = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1),
      to = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 13, 1);
    for (const source of this.state.sources ?? []) {
      if (source.id === target)
        throw new Error("전용 캘린더를 가져올 수 없어요.");
      let cursor = source.window === month ? source.cursor : undefined;
      const read = (syncToken?: string) =>
        pages<GEvent>(
          access,
          "calendars/" + encodeURIComponent(source.id) + "/events",
          {
            singleEvents: "true",
            showDeleted: "true",
            maxResults: "2500",
            timeZone: "Asia/Seoul",
            fields:
              "items(id,start,end,summary,iCalUID,status,transparency,attendees(self,responseStatus)),nextPageToken,nextSyncToken",
            ...(syncToken
              ? { syncToken }
              : {
                  timeMin: new Date(from).toISOString(),
                  timeMax: new Date(to).toISOString(),
                }),
          },
        );
      let result;
      try {
        result = await read(cursor);
      } catch (err) {
        if (!(err instanceof GoogleError && err.status === 410 && cursor))
          throw err;
        cursor = undefined;
        result = await read();
      }
      if (!cursor) source.events = {};
      for (const e of result.items) {
        const value = normalize(e);
        if (
          value &&
          Date.parse(value.start) < to &&
          Date.parse(value.end) > from
        )
          source.events[e.id] = value;
        else delete source.events[e.id];
      }
      source.window = month;
      source.cursor = result.cursor;
    }
    const rows: Projection[] = [];
    const seen = new Set<string>();
    const db = createAdminClient();
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db
        .from("schedule_blocks")
        .select("id,external_uid,starts_at,ends_at,calendar_import_id")
        .eq("user_id", this.user)
        .eq("google_external", false)
        .order("id")
        .range(offset, offset + 499);
      if (error) throw new Error("ICS 일정을 확인하지 못했어요.");
      for (const b of data) {
        const start = new Date(b.starts_at).toISOString();
        seen.add(b.id + "@snoti.app|" + start);
        if (b.external_uid && Date.parse(b.ends_at) - Date.parse(start) < DAY)
          seen.add(b.external_uid + "|" + start);
      }
      if (data.length < 500) break;
    }
    const occurrences = (this.state.sources ?? []).flatMap((source) =>
      Object.entries(source.events).map(([id, event]) => ({
        source,
        id,
        event,
      })),
    );
    // When two selected copies disagree, respect the one which blocks time.
    occurrences.sort((a, b) => Number(b.event.busy) - Number(a.event.busy));
    for (const { source, id, event } of occurrences) {
      const key = event.uid + "|" + event.start;
      if (
        event.uid &&
        (seen.has(key) ||
          seen.has(event.uid + "-" + event.start + "|" + event.start))
      )
        continue;
      if (event.uid) seen.add(key);
      const end = Math.min(to, Date.parse(event.end));
      for (let t = Math.max(from, Date.parse(event.start)); t < end; ) {
        const next = Math.min(
          end,
          (Math.floor((t + 9 * 3600000) / DAY) + 1) * DAY - 9 * 3600000,
        );
        const day = new Date(t + 9 * 3600000).toISOString().slice(0, 10);
        rows.push({
          id: hash(JSON.stringify([this.user, source.id, id, day])).slice(
            0,
            32,
          ),
          title:
            "[Google" + (event.allDay ? " · 종일" : "") + "] " + event.title,
          start: new Date(t).toISOString(),
          end: new Date(next).toISOString(),
          busy: event.busy,
        });
        t = next;
      }
    }
    delete this.state.problem;
    const tracked = Object.entries(this.binding.receipts).filter(
      ([, r]) => Date.parse(r.end) > Date.now(),
    );
    if (tracked.length) {
      const remote = await pages<{ id: string; etag: string; status?: string }>(
        access,
        "calendars/" + encodeURIComponent(target) + "/events",
        {
          fields: "items(id,etag,status),nextPageToken",
          maxResults: "2500",
        },
      );
      const etags = new Map(
        remote.items
          .filter((e) => e.status !== "cancelled")
          .map((e) => [e.id, e.etag]),
      );
      const conflicts = tracked.filter(
        ([id, r]) => etags.get(hash(this.user + "/" + id)) !== r.etag,
      );
      this.binding.conflicts ??= {};
      for (const [id, receipt] of tracked) {
        if (conflicts.some(([key]) => key === id))
          this.binding.conflicts[id] = receipt.title;
        else delete this.binding.conflicts[id];
      }
      if (conflicts.length)
        this.state.problem =
          "Google에서 수정 또는 삭제한 공부 일정 " +
          conflicts.length +
          "건이 있어요: " +
          conflicts[0][1].title;
    }
    this.state.synced = new Date().toISOString();
    await this.save(rows);
  }
}
export async function refreshBeforePlanning(user: string) {
  if ((await status(user)).connected)
    await locked(user, false, (ctx) => ctx.sync());
}
