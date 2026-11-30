/* eslint-disable @typescript-eslint/no-require-imports -- Offline integration fixture for the real route and sync worker. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ts = require("typescript");
const { test } = require("node:test");

test("OAuth, incremental import, retry, confirmed export and unlink", async () => {
  Object.assign(process.env, {
    GOOGLE_CALENDAR_CLIENT_ID: "test",
    GOOGLE_CALENDAR_CLIENT_SECRET: "test",
    GOOGLE_CALENDAR_TOKEN_KEY: crypto.randomBytes(32).toString("base64"),
    GOOGLE_CALENDAR_REDIRECT_URI: "http://localhost/api/calendar/google",
    SUPABASE_SERVICE_ROLE_KEY: "fixture",
  });
  const origin = "http://localhost",
    uri = process.env.GOOGLE_CALENDAR_REDIRECT_URI;
  let actor = "test-user",
    row,
    rows = [],
    studies = [],
    cookie,
    created = 0,
    mode = "full",
    loseInsertResponse = false,
    invalidRefresh = false;
  const remote = new Map(),
    mutations = [];
  const db = {
    from(table) {
      let patch,
        kind = "read";
      const q = {
        select: () => q,
        eq: () => q,
        or: () => q,
        not: () => q,
        order: () => q,
        update(v) {
          patch = v;
          kind = "update";
          return q;
        },
        async upsert() {
          row ??= { state: {} };
          return {};
        },
        async maybeSingle() {
          if (kind === "update" && row) Object.assign(row, patch);
          return { data: row ? structuredClone(row) : null };
        },
        async range() {
          return { data: q.study ? studies : [] };
        },
        then(resolve) {
          if (kind === "update" && row) Object.assign(row, patch);
          return Promise.resolve({}).then(resolve);
        },
      };
      q.eq = (key, val) => {
        if (table === "schedule_blocks" && key === "tone" && val === "study")
          q.study = true;
        return q;
      };
      return q;
    },
    async rpc(name, args) {
      assert.equal(name, "google_calendar_checkpoint");
      row.state = structuredClone(args.p_state);
      if (args.p_rows) rows = structuredClone(args.p_rows);
      return {};
    },
  };
  const mods = new Map();
  function load(file) {
    if (mods.has(file)) return mods.get(file);
    const m = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    function get(id) {
      if (id === "next/headers")
        return {
          cookies: async () => ({
            set: (k, v) => {
              cookie = v;
            },
            get: () => ({ value: cookie }),
          }),
        };
      if (id.endsWith("/supabase/admin"))
        return { createAdminClient: () => db };
      if (id.endsWith("/supabase/server"))
        return {
          createClient: async () => ({
            auth: {
              getUser: async () => ({
                data: { user: actor ? { id: actor } : null },
              }),
            },
          }),
        };
      if (id.startsWith("@/"))
        return load(path.resolve("src", id.slice(2) + ".ts"));
      if (id.startsWith("."))
        return load(path.resolve(path.dirname(file), id + ".ts"));
      return require(id);
    }
    new Function("require", "module", "exports", code)(get, m, m.exports);
    mods.set(file, m.exports);
    return m.exports;
  }
  const { GET, POST } = load(
    path.resolve("src/app/api/calendar/google/route.ts"),
  );
  const { scopes } = load(path.resolve("src/lib/google-calendar/google.ts"));
  const post = (action, extra = {}, source = origin) =>
    POST(
      new Request(uri, {
        method: "POST",
        headers: { origin: source, "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      }),
    );
  const nativeFetch = global.fetch;
  const day = new Date().toISOString().slice(0, 10);
  const e = (id, summary) => ({
    id,
    summary,
    start: { dateTime: day + "T10:00:00-05:00" },
    end: { dateTime: day + "T12:00:00-05:00" },
  });
  global.fetch = async (input, opts) => {
    const u = new URL(input),
      body =
        opts.body && !(opts.body instanceof URLSearchParams)
          ? JSON.parse(opts.body)
          : null;
    if (u.hostname === "oauth2.googleapis.com") {
      if (invalidRefresh) return Response.json({}, { status: 400 });
      assert.ok(
        opts.body.get("code_verifier") || opts.body.get("refresh_token"),
      );
      return Response.json({
        scope: scopes.join(" "),
        access_token: "access",
        refresh_token: "secret-refresh",
        expires_in: 0,
      });
    }
    const p = u.pathname,
      cursor = u.searchParams.get("syncToken");
    if (p.endsWith("/calendarList"))
      return Response.json({
        items: [
          { id: "home", primary: true, accessRole: "owner" },
          { id: "target", summary: "Snoti", accessRole: "owner" },
        ],
      });
    if (p.endsWith("/calendars")) {
      created++;
      return Response.json({ id: "target" });
    }
    if (p.endsWith("/home/events")) {
      if (mode === "expired" && cursor)
        return Response.json({}, { status: 410 });
      if (mode === "fail") return Response.json({}, { status: 429 });
      if (cursor) {
        assert.equal(u.searchParams.get("timeMin"), null);
        return Response.json({
          items: [{ id: "b", status: "cancelled" }, e("a", "변경")],
          nextSyncToken: "two",
        });
      }
      assert.equal(u.searchParams.get("singleEvents"), "true");
      if (u.searchParams.has("pageToken"))
        return Response.json({
          items: [
            {
              id: "b",
              summary: "종일",
              transparency: "transparent",
              start: { date: day },
              end: {
                date: new Date(Date.parse(day) + 86400000)
                  .toISOString()
                  .slice(0, 10),
              },
            },
          ],
          nextSyncToken: "one",
        });
      return Response.json({ items: [e("a", "첫 일정")], nextPageToken: "p2" });
    }
    assert.ok(p.includes("/target/events"), p);
    const id = p.split("/").pop();
    if (opts.method === "GET")
      return id === "events"
        ? Response.json({ items: [...remote.values()] })
        : remote.has(id)
          ? Response.json(remote.get(id))
          : Response.json({}, { status: 404 });
    mutations.push(opts.method);
    if (opts.method === "POST") {
      assert.ok(!remote.has(body.id));
      const stamp = new Date().toISOString();
      remote.set(body.id, {
        ...body,
        etag: "v1",
        created: stamp,
        updated: stamp,
      });
      if (loseInsertResponse) {
        loseInsertResponse = false;
        throw Error("connection interrupted");
      }
      return Response.json(remote.get(body.id));
    }
    assert.equal(opts.headers["If-Match"], remote.get(id).etag);
    if (opts.method === "PATCH") {
      remote.set(id, { ...remote.get(id), ...body, etag: "v2" });
      return Response.json(remote.get(id));
    }
    remote.delete(id);
    return new Response(null, { status: 204 });
  };
  try {
    assert.equal(
      (await post("connect", {}, "https://elsewhere.invalid")).status,
      403,
    );
    actor = null;
    assert.equal((await post("connect")).status, 401);
    actor = "test-user";
    assert.equal((await (await post("sync")).json()).connected, false);
    const start = async () =>
      new URL((await (await post("connect")).json()).url);
    await start();
    assert.match(
      (await GET(new Request(uri + "?code=test&state=wrong"))).headers.get(
        "location",
      ),
      /failed/,
    );
    const auth = await start();
    assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
    assert.match(
      (
        await GET(
          new Request(
            uri + "?code=test&state=" + auth.searchParams.get("state"),
          ),
        )
      ).headers.get("location"),
      /connected/,
    );
    assert.ok(!JSON.stringify(row).includes("secret-refresh"));
    assert.equal(rows.filter((r) => !r.busy).length, 1);
    assert.equal(rows.find((r) => r.busy).start, day + "T15:00:00.000Z");
    await post("sync");
    assert.ok(rows.every((r) => r.busy && r.title.includes("변경")));
    const snapshot = JSON.stringify(rows);
    mode = "fail";
    assert.equal((await post("sync")).status, 429);
    assert.equal(JSON.stringify(rows), snapshot);
    invalidRefresh = true;
    assert.equal((await post("sync")).status, 401);
    invalidRefresh = false;
    mode = "expired";
    assert.equal((await post("sync")).status, 200);
    assert.equal(rows.filter((r) => !r.busy).length, 1);
    assert.equal(created, 1);
    assert.equal((await post("select", { ids: ["target"] })).status, 400);
    const future = new Date(Date.now() + 86400000).toISOString();
    studies = [
      {
        id: "70000000-0000-4000-8000-000000000001",
        title: "복습",
        starts_at: future,
        ends_at: new Date(Date.now() + 90000000).toISOString(),
        is_ai_placed: true,
        status: "scheduled",
      },
    ];
    const preview = async () => await (await post("preview")).json();
    let plan = await preview();
    assert.equal(plan.changes.length, 1);
    assert.equal(remote.size, 0);
    loseInsertResponse = true;
    assert.equal((await post("export", { version: plan.version })).status, 400);
    assert.equal(remote.size, 1);
    assert.equal((await post("export", { version: plan.version })).status, 200);
    assert.equal((await preview()).changes.length, 0);
    studies[0].title = "새 계획";
    plan = await preview();
    await post("export", { version: plan.version });
    assert.deepEqual(mutations, ["POST", "PATCH"]);
    const saved = [...remote.values()][0];
    saved.etag = "external";
    studies = [];
    plan = await preview();
    assert.equal((await post("export", { version: plan.version })).status, 400);
    assert.equal(remote.size, 1);
    saved.etag = "v2";
    await post("export", { version: plan.version });
    assert.equal(remote.size, 0);
    studies = [
      {
        id: "70000000-0000-4000-8000-000000000002",
        title: "보존할 공부",
        starts_at: future,
        ends_at: new Date(Date.now() + 90000000).toISOString(),
        is_ai_placed: true,
        status: "scheduled",
      },
    ];
    plan = await preview();
    await post("export", { version: plan.version });
    remote.clear(); // User deletes a managed event in Google.
    assert.equal((await post("sync")).status, 200);
    const linked = await (await GET(new Request(uri))).json();
    assert.equal(linked.conflicts[studies[0].id], "공부 · 보존할 공부");
    assert.equal(
      (await post("keep-google", { id: studies[0].id })).status,
      200,
    );
    assert.equal((await preview()).changes.length, 0);
    await post("disconnect");
    assert.equal(rows.length, 0);
    assert.equal(row.state.credentials, undefined);
    assert.equal((await (await post("sync")).json()).connected, false);
    const again = await start();
    assert.match(
      (
        await GET(
          new Request(
            uri + "?code=again&state=" + again.searchParams.get("state"),
          ),
        )
      ).headers.get("location"),
      /connected/,
    );
    assert.equal(created, 1);
  } finally {
    global.fetch = nativeFetch;
  }
});
