/* eslint-disable @typescript-eslint/no-require-imports -- Isolated PostgreSQL multi-connection test. */
// Starts its OWN loopback-only disposable cluster. Never reads .env or accepts a
// service database URL. Test tools live outside the application's dependencies.
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { execFileSync } = require("node:child_process");
const { createRequire } = require("node:module");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const toolRoot = process.env.RECURRING_PG_TOOLS || path.join(root, "node_modules/.cache/recurring-postgres-tools");
const testRequire = createRequire(path.join(toolRoot, "package.json"));
const { Client } = testRequire("pg");
const owner = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
const date = "2030-11-18";
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const outcome = (promise) => promise.then((value) => ({ value }), (error) => ({ error }));
function success(result) { if (result.error) throw result.error; return result.value; }

async function run() {
  const binaries = await import(pathToFileURL(testRequire.resolve("@embedded-postgres/windows-x64")).href);
  const parent = path.resolve(root, ".next");
  fs.mkdirSync(parent, { recursive: true });
  const workspace = fs.mkdtempSync(path.join(parent, "recurring-pg-"));
  const data = path.join(workspace, "data");
  let started = false;
  const clients = [];
  try {
    const port = await new Promise((done) => {
      const socket = net.createServer();
      socket.listen(0, "127.0.0.1", () => { const selected = socket.address().port; socket.close(() => done(selected)); });
    });
    execFileSync(binaries.initdb, ["-D", data, "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"], { windowsHide: true, stdio: "pipe", timeout: 30000 });
    started = true;
    // Do not inherit captured pipes into the background Windows server process.
    execFileSync(binaries.pg_ctl, ["-D", data, "-l", path.join(workspace, "server.log"), "-o", `-h 127.0.0.1 -p ${port}`, "-w", "start"], { windowsHide: true, stdio: "ignore", timeout: 30000 });
    async function connect(userId) {
      const client = new Client({ host: "127.0.0.1", port, database: "postgres", user: "postgres", ssl: false });
      await client.connect(); clients.push(client);
      await client.query("set statement_timeout='8s'; set lock_timeout='6s'");
      if (userId) {
        await client.query("select set_config('request.jwt.claim.sub',$1,false)", [userId]);
        await client.query("set role authenticated");
      }
      return client;
    }
    const admin = await connect();
    console.log((await admin.query("select version() as version")).rows[0].version);
    await admin.query(`
      create role service_role bypassrls; create role authenticated; create role anon; create schema auth;
      create table auth.users(id uuid primary key, raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema public,auth to authenticated,anon;
      grant execute on function auth.uid() to authenticated,anon;
      alter default privileges in schema public grant select,insert,update,delete on tables to authenticated;
    `);
    for (const file of fs.readdirSync(path.join(root, "supabase/migrations")).filter((name) => name.endsWith(".sql")).sort()) {
      await admin.query("begin");
      await admin.query(fs.readFileSync(path.join(root, "supabase/migrations", file), "utf8"));
      await admin.query("commit");
    }
    await admin.query("insert into auth.users(id) values ($1),($2)", [owner, other]);
    const a = await connect(owner), b = await connect(owner), outsider = await connect(other);
    let count = 0;
    async function check(name, fn) {
      // Only fixtures in this newly initialized disposable cluster are cleared.
      await admin.query("delete from public.schedule_blocks; delete from public.routines; delete from public.courses");
      await fn(); console.log(`PASS ${++count}: ${name}`);
    }
    async function seed(kind = "routine") {
      const table = kind === "routine" ? "routines" : "courses";
      const id = (await admin.query(`insert into public.${table}(user_id,name) values ($1,'테스트 원본') returning id`, [owner])).rows[0].id;
      const column = kind === "routine" ? "routine_id" : "course_id";
      const block = (await admin.query(`insert into public.schedule_blocks(user_id,${column},title,tone,starts_at,ends_at) values ($1,$2,'발생 건',$3,$4,$5) returning id`, [owner, id, kind, `${date}T10:00:00+09:00`, `${date}T12:00:00+09:00`])).rows[0].id;
      if (kind === "class") await admin.query("insert into public.course_meetings(course_id,weekday,start_time,end_time) values ($1,1,'10:00','12:00')", [id]);
      return { id, block, kind };
    }
    async function cancel(client, source) {
      return (await client.query("select public.cancel_recurring_occurrence($1,$2,$3) as data", [source.kind === "class" ? source.id : null, source.kind === "routine" ? source.id : null, date])).rows[0].data;
    }
    const restore = (client, id) => client.query("select public.restore_recurring_occurrence($1)", [id]);
    const whole = (client, source) => client.query(source.kind === "class"
      ? "select public.delete_course_recurring_schedule($1)" : "select public.delete_routine_recurring_schedule($1)", [source.id]);
    const rows = async (table) => Number((await admin.query(`select count(*) as n from public.${table}`)).rows[0].n);
    async function blocked(client) {
      for (let attempt = 0; attempt < 100; attempt++) {
        if ((await admin.query("select cardinality(pg_blocking_pids($1)) > 0 as blocked", [client.processID])).rows[0].blocked) return;
        await pause(20);
      }
      throw new Error("Expected an actual blocked PostgreSQL connection");
    }
    await check("concurrent duplicate cancellations return the same ID and original snapshot", async () => {
      const source = await seed();
      await a.query("begin"); const first = await cancel(a, source);
      const second = outcome(cancel(b, source)); await blocked(b);
      await a.query("commit");
      assert.deepEqual(success(await second), first);
      assert.equal(await rows("schedule_blocks"), 0); assert.equal(await rows("recurring_event_exceptions"), 1);
    });
    await check("concurrent duplicate restores create exactly one original occurrence", async () => {
      const source = await seed(), deletion = await cancel(a, source);
      await a.query("begin"); await restore(a, deletion.id);
      const second = outcome(restore(b, deletion.id)); await blocked(b);
      await a.query("commit"); success(await second);
      assert.equal(await rows("schedule_blocks"), 1); assert.equal(await rows("recurring_event_exceptions"), 0);
    });
    await check("a restore waiting for cancellation observes the committed snapshot", async () => {
      const source = await seed();
      await a.query("begin"); const deletion = await cancel(a, source);
      const second = outcome(restore(b, deletion.id)); await blocked(b);
      await a.query("commit"); success(await second);
      assert.equal(await rows("schedule_blocks"), 1); assert.equal(await rows("recurring_event_exceptions"), 0);
    });
    for (const kind of ["class", "routine"]) {
      await check(`full ${kind} deletion in another tab retires a waiting undo`, async () => {
        const source = await seed(kind), deletion = await cancel(a, source);
        await a.query("begin"); await whole(a, source);
        const second = outcome(restore(b, deletion.id)); await blocked(b);
        await a.query("commit"); success(await second);
        assert.equal(await rows("schedule_blocks"), 0); assert.equal(await rows("recurring_event_exceptions"), 0);
        if (kind === "class") { assert.equal(await rows("courses"), 1); assert.equal(await rows("course_meetings"), 0); }
        else assert.equal(await rows("routines"), 0);
      });
    }
    await check("full routine deletion waiting for undo wins last without resurrecting data", async () => {
      const source = await seed(), deletion = await cancel(a, source);
      await a.query("begin"); await restore(a, deletion.id);
      const second = outcome(whole(b, source)); await blocked(b);
      await a.query("commit"); success(await second);
      assert.equal(await rows("routines"), 0); assert.equal(await rows("schedule_blocks"), 0);
    });
    await check("concurrent ordinary INSERT commits first: undo rejects overlap atomically", async () => {
      const source = await seed(), deletion = await cancel(a, source);
      await a.query("begin");
      await a.query("insert into public.schedule_blocks(user_id,title,tone,starts_at,ends_at) values ($1,'새 공부','study',$2,$3)", [owner, `${date}T10:30:00+09:00`, `${date}T11:30:00+09:00`]);
      const second = outcome(restore(b, deletion.id)); await blocked(b);
      await a.query("commit");
      assert.equal((await second).error?.code, "23P01");
      assert.equal(await rows("schedule_blocks"), 1); assert.equal(await rows("recurring_event_exceptions"), 1);
    });
    await check("undo commits first: concurrent stale AI exam-plan write is rejected", async () => {
      const source = await seed("class"), deletion = await cancel(a, source);
      const expected = (await a.query("select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]') as data from public.courses c where user_id=$1", [owner])).rows[0].data;
      await a.query("begin"); await restore(a, deletion.id);
      const second = outcome(b.query("select public.replace_exam_plan($1,$2,$3,$4,$5)", ["[]", JSON.stringify(expected), [], "[]", "[]"]));
      await blocked(b); await a.query("commit");
      assert.match((await second).error?.message ?? "", /일정이나 시험 정보가 변경/);
      assert.equal(await rows("schedule_blocks"), 1);
    });
    await check("RPC and direct INSERT ownership checks reject a different user", async () => {
      const source = await seed();
      await assert.rejects(() => cancel(outsider, source), (error) => error.code === "42501");
      await assert.rejects(() => outsider.query("insert into public.recurring_event_exceptions(routine_id,occurrence_date) values ($1,$2)", [source.id, date]), (error) => error.code === "42501");
      assert.equal(await rows("schedule_blocks"), 1); assert.equal(await rows("recurring_event_exceptions"), 0);
    });
    console.log(`${count} multi-connection concurrency scenarios passed`);
  } finally {
    for (const client of clients) await client.end().catch(() => {});
    if (started) execFileSync(binaries.pg_ctl, ["-D", data, "-m", "fast", "-w", "stop"], { windowsHide: true, stdio: "ignore", timeout: 30000 });
    if (workspace.startsWith(parent + path.sep) && path.basename(workspace).startsWith("recurring-pg-")) {
      fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
