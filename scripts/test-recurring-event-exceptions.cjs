/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node CommonJS test runner. */
/* Run with Node after installing PGlite as temporary test tooling (see docs).
 * Uses the real migrations, RLS, triggers, generators, deletion helpers and planner.
 * No credentials, network requests or service database are used.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { PGlite } = require(process.env.PGLITE_MODULE_PATH || "@electric-sql/pglite");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const modules = new Map();
function loadTs(file) {
  const filename = path.join(root, file);
  if (modules.has(filename)) return modules.get(filename).exports;
  const mod = { exports: {} };
  modules.set(filename, mod);
  const js = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const nativeRequire = createRequire(filename);
  const localRequire = (id) => {
    if (id.startsWith("@/")) return loadTs(`src/${id.slice(2)}.ts`);
    if (id.startsWith(".")) {
      const relativeFile = path.resolve(path.dirname(filename), `${id}.ts`);
      if (fs.existsSync(relativeFile)) return loadTs(path.relative(root, relativeFile));
    }
    return nativeRequire(id);
  };
  new Function("require", "module", "exports", js)(localRequire, mod, mod.exports);
  return mod.exports;
}
const {
  generateRoutineBlocks, generateClassBlocks, saveScheduleBlocks,
  regenerateRoutineBlocksForRoutine, regenerateClassBlocksForCourse,
  loadScheduleBlocks, deleteScheduleBlockById,
} = loadTs("src/lib/supabase/scheduleBlocks.ts");
const { deleteRecurringOccurrence, restoreRecurringOccurrence, deleteRecurringSeries, recurringSeriesForBlock } =
  loadTs("src/lib/supabase/recurringEventExceptions.ts");
const { toDateOnly } = loadTs("src/lib/scheduling/format.ts");
const { placeStudyBlocks, calculateAvailableStudyTime } = loadTs("src/lib/scheduling/placeStudyBlocks.ts");
const { planStudyBlockMoves } = loadTs("src/lib/scheduling/appointmentRebalance.ts");

const db = new PGlite();
const owner = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
const routine = "10000000-0000-0000-0000-000000000001";
const otherRoutine = "10000000-0000-0000-0000-000000000002";
const midnightRoutine = "10000000-0000-0000-0000-000000000003";
const course = "20000000-0000-0000-0000-000000000001";
const foreignCourse = "20000000-0000-0000-0000-000000000002";
const importId = "30000000-0000-0000-0000-000000000001";
const semester = { startDate: "2026-11-09", endDate: "2026-11-30" };
const meetings = [{ weekday: 1, startTime: "10:00", endTime: "12:00" }];
const routineInput = { routineId: routine, routineName: "동아리", meetings };
let activeUser = owner;

// Minimal Supabase query transport backed by PostgreSQL, rather than a fake
// exception implementation. Each app query executes with the authenticated role.
const identifier = (name) => {
  assert.match(name, /^[a-z_]+$/);
  return `"${name}"`;
};
function client() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: activeUser } } }) },
    rpc: async (name, args) => {
      try {
        if (name === "cancel_recurring_occurrence") {
          const result = await db.query("select public.cancel_recurring_occurrence($1::uuid,$2::uuid,$3::date) as data", [args.p_course_id, args.p_routine_id, args.p_occurrence_date]);
          return { data: result.rows[0].data, error: null };
        }
        await db.query(`select public.${identifier(name)}($1::uuid)`, [args.p_exception_id ?? args.p_course_id ?? args.p_routine_id]);
        return { data: null, error: null };
      } catch (error) { return { data: null, error }; }
    },
    from(table) {
      let mode = "select", payload, columns = "*", conflict;
      const where = [], params = [];
      let order = "", single = false;
      const bind = (value) => { params.push(value); return `$${params.length}`; };
      let page="";
      const query = {
        select(value = "*") { columns = value; return query; },
        insert(value) { mode = "insert"; payload = value; return query; },
        upsert(value, options) { mode = "insert"; payload = value; conflict = options; return query; },
        delete() { mode = "delete"; return query; },
        eq(key, value) { where.push(`b.${identifier(key)} = ${bind(value)}`); return query; },
        in(key, values) { where.push(`b.${identifier(key)} in (${values.map(bind).join(",")})`); return query; },
        gte(key, value) { where.push(`b.${identifier(key)} >= ${bind(value)}`); return query; },
        lte(key, value) { where.push(`b.${identifier(key)} <= ${bind(value)}`); return query; },
        range(from,to) { page = ` limit ${Number(to-from+1)} offset ${Number(from)}`; return query; },
        order(key) { order = ` order by b.${identifier(key)}`; return query; },
        maybeSingle() { single = true; return query; },
        async then(resolve) {
          try {
            const suffix = where.length ? ` where ${where.join(" and ")}` : "";
            let rows;
            if (mode === "insert") {
              rows = [];
              for (const row of Array.isArray(payload) ? payload : [payload]) {
                const keys = Object.keys(row);
                let sql = `insert into public.${identifier(table)} (${keys.map(identifier).join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")})`;
                if (conflict) sql += ` on conflict (${conflict.onConflict.split(",").map(identifier).join(",")}) do nothing`;
                sql += " returning *";
                rows.push(...(await db.query(sql, Object.values(row))).rows);
              }
            } else if (mode === "delete") {
              rows = (await db.query(`delete from public.${identifier(table)} b${suffix} returning *`, params)).rows;
            } else {
              let select = "b.*";
              let joins = "";
              if (columns.includes("courses(name)")) {
                select = "b.*, case when c.id is null then null else jsonb_build_object('name', c.name) end as courses, null as duplicate_assignment";
                joins = " left join public.courses c on c.id = b.course_id";
              } else if (columns !== "*") {
                select = columns.split(",").map((c) => `b.${identifier(c.trim())}`).join(",");
              }
              rows = (await db.query(`select ${select} from public.${identifier(table)} b${joins}${suffix}${order}${page}`, params)).rows;
            }
            return resolve({ data: single ? rows[0] ?? null : rows, error: null });
          } catch (error) { return resolve({ data: null, error }); }
        },
      };
      return query;
    },
  };
}
async function asUser(id) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec("set role authenticated");
  activeUser = id;
}
async function count(sql, params = []) {
  return Number((await db.query(`select count(*) as n ${sql}`, params)).rows[0].n);
}
async function blockFor(id, date) {
  const blocks = await loadScheduleBlocks(client(), { from: date, to: date });
  return blocks.find((b) => b.routineId === id || (b.tone === "class" && b.courseId === id));
}
let passed = 0;
async function check(name, fn) {
  await fn();
  console.log(`PASS ${++passed}: ${name}`);
}

async function main() {
  await db.exec(`
    create role service_role bypassrls; create role authenticated;
    create role anon;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
  `);
  for (const name of fs.readdirSync(path.join(root, "supabase/migrations")).filter((n) => n.endsWith(".sql")).sort()) {
    await db.exec(fs.readFileSync(path.join(root, "supabase/migrations", name), "utf8"));
  }
  console.log("Applied all repository migrations to isolated PostgreSQL");
  await check("exception capture is wired to a BEFORE INSERT row trigger", async () => {
    const triggers = (await db.query("select pg_get_triggerdef(oid) as definition from pg_trigger where tgrelid='public.recurring_event_exceptions'::regclass and not tgisinternal")).rows;
    assert.ok(triggers.some((row) => /BEFORE INSERT.*FOR EACH ROW EXECUTE FUNCTION.*apply_recurring_event_exception/.test(row.definition)));
  });
  await db.query("insert into auth.users(id) values ($1), ($2)", [owner, other]);
  await check("Google snapshots, stale leases, read-only events, ownership and AI conflict checks", async () => {
    const lease="60000000-0000-0000-0000-000000000001";
    const rows=[{id:"70000000-0000-0000-0000-000000000001",busy:true,title:"Busy",start:"2031-03-04T00:00:00Z",end:"2031-03-04T02:00:00Z"},
      {id:"70000000-0000-0000-0000-000000000002",busy:false,title:"Free",start:"2031-03-04T03:00:00Z",end:"2031-03-04T04:00:00Z"}];
    await db.query("insert into public.google_calendar_links(user_id,lease,lease_until) values ($1,$2,now()+interval '3 minutes')",[owner,lease]);
    const save=(lock,events)=>db.query("select public.google_calendar_checkpoint($1,$2,$3,$4)",[owner,lock,'{}',JSON.stringify(events)]);
    await save(lease,rows);await save(lease,rows);
    await assert.rejects(save(other,[]),/expired/);
    await asUser(owner);
    await assert.rejects(db.query("select state from public.google_calendar_links"),/permission denied/);
    await assert.rejects(save(lease,[]),/permission denied/);
    assert.equal((await db.query("update public.schedule_blocks set title='changed' where google_external returning id")).rows.length,0);
    assert.equal((await db.query("delete from public.schedule_blocks where google_external returning id")).rows.length,0);
    assert.equal((await db.query("select id from public.schedule_blocks where google_external")).rows.length,1);
    assert.equal((await db.query("select id from public.google_free_events")).rows.length,1);
    await assert.rejects(db.query("insert into public.schedule_blocks(user_id,title,tone,starts_at,ends_at,is_ai_placed) values ($1,'study','study',$2,$3,true)",[owner,rows[0].start,rows[0].end]),/Google/);
    await asUser(other);
    assert.equal((await db.query("select id from public.google_free_events")).rows.length,0);
    assert.equal((await db.query("select id from public.schedule_blocks where google_external")).rows.length,0);
    await db.exec("reset role");
    await save(lease,[]);
    assert.equal((await db.query("select id from public.schedule_blocks where google_external")).rows.length,0);
  });
  await db.query("insert into public.courses(id,user_id,name) values ($1,$2,'수업'), ($3,$4,'다른 사용자 수업')", [course, owner, foreignCourse, other]);
  await db.query("insert into public.routines(id,user_id,name) values ($1,$2,'동아리'), ($3,$2,'별도 일정'), ($4,$2,'자정 일정')", [routine, owner, otherRoutine, midnightRoutine]);
  await db.query("insert into public.course_meetings(course_id,weekday,start_time,end_time) values ($1,1,'10:00','12:00')", [course]);
  await db.query("insert into public.routine_meetings(routine_id,weekday,start_time,end_time) values ($1,1,'10:00','12:00')", [routine]);
  await db.query("insert into public.calendar_imports(id,user_id,label,source_url) values ($1,$2,'테스트','https://example.invalid/test.ics')", [importId, owner]);
  await asUser(owner);
  await saveScheduleBlocks(client(), [
    ...generateRoutineBlocks(semester, [routineInput, { ...routineInput, routineId: otherRoutine, meetings: [{ weekday: 1, startTime: "14:00", endTime: "15:00" }] }], owner),
    ...generateClassBlocks(semester, [{ courseId: course, courseName: "수업", meetings: [{ weekday: 1, startTime: "08:00", endTime: "09:00" }] }], owner),
  ]);
  const selected = await blockFor(routine, "2026-11-16");
  assert.ok(selected);
  let selectedDeletion;
  let classDeletion;

  await check("only selected date disappears; earlier/later occurrences and rules survive", async () => {
    selectedDeletion = await deleteRecurringOccurrence(client(), selected);
    assert.equal(selectedDeletion.blocks[0].id, selected.id);
    assert.equal(await blockFor(routine, "2026-11-16"), undefined);
    assert.ok(await blockFor(routine, "2026-11-09"));
    assert.ok(await blockFor(routine, "2026-11-23"));
    assert.ok(await blockFor(otherRoutine, "2026-11-16"));
    assert.equal(await count("from public.routine_meetings where routine_id=$1", [routine]), 1);
    assert.equal(await count("from public.routines where id=$1", [routine]), 1);
  });
  await check("duplicate deletion is idempotent and another date can be excluded", async () => {
    const repeated = await deleteRecurringOccurrence(client(), selected);
    assert.equal(repeated.id, selectedDeletion.id);
    assert.deepEqual(repeated.blocks, selectedDeletion.blocks);
    await deleteRecurringOccurrence(client(), selected);
    assert.equal(await count("from public.recurring_event_exceptions where routine_id=$1", [routine]), 1);
    await deleteRecurringOccurrence(client(), await blockFor(routine, "2026-11-23"));
    assert.equal(await count("from public.recurring_event_exceptions where routine_id=$1", [routine]), 2);
  });
  await check("undo restores original occurrence IDs and dates, and is safe to retry", async () => {
    await restoreRecurringOccurrence(client(), selectedDeletion.id);
    assert.equal((await blockFor(routine, "2026-11-16")).id, selected.id);
    assert.equal(await blockFor(routine, "2026-11-23"), undefined);
    await restoreRecurringOccurrence(client(), selectedDeletion.id);
    assert.equal(await count("from public.schedule_blocks where id=$1", [selected.id]), 1);
    selectedDeletion = await deleteRecurringOccurrence(client(), selected);
  });
  await check("failed undo rolls back exception removal and permits retry", async () => {
    // Reusing an occurrence UUID must fail rather than silently drop the snapshot.
    await saveScheduleBlocks(client(), [{ user_id: owner, id: selected.id, title: "충돌", tone: "personal", starts_at: "2026-11-16T15:00:00+09:00", ends_at: "2026-11-16T16:00:00+09:00" }]);
    await assert.rejects(() => restoreRecurringOccurrence(client(), selectedDeletion.id), /duplicate key/i);
    assert.equal(await count("from public.recurring_event_exceptions where id=$1", [selectedDeletion.id]), 1);
    await deleteScheduleBlockById(client(), selected.id);
    await restoreRecurringOccurrence(client(), selectedDeletion.id);
    assert.equal((await blockFor(routine, "2026-11-16")).id, selected.id);
    selectedDeletion = await deleteRecurringOccurrence(client(), selected);
  });
  await check("regeneration preserves both exceptions and previous/next weeks", async () => {
    await regenerateRoutineBlocksForRoutine(client(), { ...routineInput, semester });
    assert.equal(await blockFor(routine, "2026-11-16"), undefined);
    assert.equal(await blockFor(routine, "2026-11-23"), undefined);
    assert.ok(await blockFor(routine, "2026-11-09"));
    assert.ok(await blockFor(routine, "2026-11-30"));
  });
  await check("new session and daily/weekly/monthly range queries agree", async () => {
    await asUser(other);
    await asUser(owner);
    for (const range of [
      { from: "2026-11-16", to: "2026-11-16" },
      { from: "2026-11-16", to: "2026-11-22" },
      { from: "2026-11-01", to: "2026-11-30" },
    ]) {
      const result = await loadScheduleBlocks(client(), range);
      assert.ok(!result.some((b) => b.routineId === routine && toDateOnly(b.startsAt) === "2026-11-16"));
    }
  });
  await check("KST midnight and end of day never cancel the adjacent date", async () => {
    await saveScheduleBlocks(client(), ["2026-11-15T23:59:00+09:00", "2026-11-16T00:00:00+09:00", "2026-11-16T23:59:00+09:00", "2026-11-17T00:00:00+09:00"].map((starts_at) => ({
      user_id: owner, routine_id: midnightRoutine, tone: "routine", title: "경계", starts_at,
      ends_at: new Date(new Date(starts_at).getTime() + 60000).toISOString(),
    })));
    // Database returns UTC timestamps: Nov 15 15:00Z is Nov 16 midnight KST.
    const deleted = await deleteRecurringOccurrence(client(), await blockFor(midnightRoutine, "2026-11-16"));
    assert.equal(deleted.blocks.length, 2);
    assert.equal(await blockFor(midnightRoutine, "2026-11-16"), undefined);
    assert.ok(await blockFor(midnightRoutine, "2026-11-15"));
    assert.ok(await blockFor(midnightRoutine, "2026-11-17"));
    await restoreRecurringOccurrence(client(), deleted.id);
    assert.equal(await count("from public.schedule_blocks where routine_id=$1", [midnightRoutine]), 4);
    await deleteRecurringOccurrence(client(), await blockFor(midnightRoutine, "2026-11-16"));
  });
  await check("another user cannot read, create, alter or delete exceptions", async () => {
    await asUser(other);
    assert.equal(await count("from public.recurring_event_exceptions"), 0);
    await assert.rejects(() => deleteRecurringOccurrence(client(), selected), /본인 소유|row-level security/i);
    await restoreRecurringOccurrence(client(), selectedDeletion.id);
    assert.equal((await db.query("update public.recurring_event_exceptions set occurrence_date='2026-11-17' returning id")).rows.length, 0);
    assert.equal((await db.query("delete from public.recurring_event_exceptions returning id")).rows.length, 0);
    await assert.rejects(() => deleteRecurringSeries(client(), { ...selected, tone: "class", courseId: course, routineId: null }), /과목을 찾을 수 없어요/);
    await asUser(owner);
    assert.equal(await blockFor(routine, "2026-11-16"), undefined);
    assert.ok(await blockFor(routine, "2026-11-30"));
  });
  await check("class exception survives regeneration without changing course data", async () => {
    const classBlock = await blockFor(course, "2026-11-16");
    classDeletion = await deleteRecurringOccurrence(client(), classBlock);
    await regenerateClassBlocksForCourse(client(), { courseId: course, courseName: "수업", meetings, semester });
    assert.equal(await blockFor(course, "2026-11-16"), undefined);
    assert.ok(await blockFor(course, "2026-11-23"));
    assert.equal(await count("from public.course_meetings where course_id=$1", [course]), 1);
  });
  await check("a failed exception insert rolls back removal of existing occurrences", async () => {
    const remaining = await blockFor(otherRoutine, "2026-11-30");
    // Both parents violates the table check AFTER the BEFORE trigger ran.
    await assert.rejects(() => db.query("insert into public.recurring_event_exceptions(course_id,routine_id,occurrence_date) values ($1,$2,'2026-11-30')", [course, otherRoutine]), /원본을 하나|check constraint/i);
    const after = await blockFor(otherRoutine, "2026-11-30");
    assert.equal(after.id, remaining.id);
    assert.ok(await blockFor(course, "2026-11-30"));
  });
  await check("owners cannot mutate exception identities and anonymous access is denied", async () => {
    assert.equal((await db.query("update public.recurring_event_exceptions set occurrence_date='2026-11-17' returning id")).rows.length, 0);
    assert.equal((await db.query("delete from public.recurring_event_exceptions returning id")).rows.length, 0);
    await db.exec("reset role; set role anon");
    await assert.rejects(() => db.query("select * from public.recurring_event_exceptions"), /permission denied/i);
    await assert.rejects(() => db.query("select public.delete_course_recurring_schedule($1)", [course]), /permission denied/i);
    await assert.rejects(() => db.query("select public.restore_recurring_occurrence($1)", [selectedDeletion.id]), /permission denied/i);
    await asUser(owner);
  });
  await check("client-provided restore snapshots are overwritten with actual owned blocks", async () => {
    const original = await blockFor(otherRoutine, "2026-11-09");
    const result = await db.query("insert into public.recurring_event_exceptions(routine_id,occurrence_date,deleted_blocks) values ($1,'2026-11-09',$2::jsonb) returning id,deleted_blocks", [otherRoutine, JSON.stringify([{ user_id: other, title: "forged" }])]);
    const snapshot = result.rows[0];
    assert.equal(snapshot.deleted_blocks[0].id, original.id);
    assert.equal(snapshot.deleted_blocks[0].user_id, owner);
    await restoreRecurringOccurrence(client(), snapshot.id);
    assert.equal((await blockFor(otherRoutine, "2026-11-09")).id, original.id);
  });
  await check("every schedule column survives JSON roundtrip including moved AI history", async () => {
    const original = await blockFor(otherRoutine, "2026-11-09");
    await db.query("update public.schedule_blocks set originally_ai_placed=true, is_ai_placed=false, is_locked=true, status='completed', completion_method='manual', actual_minutes=67, rebalanced_at='2026-11-09T00:00:00Z', replaced_by_rebalance=true, placement_reasons='[{\"tag\":\"이력\",\"description\":\"보존\"}]'::jsonb where id=$1", [original.id]);
    const before = (await db.query("select to_jsonb(b) as data from public.schedule_blocks b where id=$1", [original.id])).rows[0].data;
    const deletion = await deleteRecurringOccurrence(client(), original);
    await restoreRecurringOccurrence(client(), deletion.id);
    const after = (await db.query("select to_jsonb(b) as data from public.schedule_blocks b where id=$1", [original.id])).rows[0].data;
    assert.deepEqual(after, before);
    const columns = (await db.query("select attname from pg_attribute where attrelid='public.schedule_blocks'::regclass and attnum>0 and not attisdropped")).rows.map((row) => row.attname).sort();
    assert.deepEqual(Object.keys(before).sort(), columns);
  });
  await check("a constraint failure after the BEFORE trigger restores every deleted row", async () => {
    const original = await blockFor(otherRoutine, "2026-11-09");
    await db.exec("reset role");
    await db.exec(`alter table public.recurring_event_exceptions add constraint test_reject_capture check (not (routine_id='${otherRoutine}' and occurrence_date='2026-11-09'))`);
    await asUser(owner);
    await assert.rejects(() => deleteRecurringOccurrence(client(), original), /test_reject_capture/);
    assert.equal((await blockFor(otherRoutine, "2026-11-09")).id, original.id);
    assert.equal(await count("from public.recurring_event_exceptions where routine_id=$1 and occurrence_date='2026-11-09'", [otherRoutine]), 0);
    await db.exec("reset role; alter table public.recurring_event_exceptions drop constraint test_reject_capture");
    await asUser(owner);
  });
  await check("restore rejects overlaps including overnight blocks without changing either schedule", async () => {
    const original = await blockFor(otherRoutine, "2026-11-23");
    const deletion = await deleteRecurringOccurrence(client(), original);
    for (const [start, end] of [["2026-11-23T14:30:00+09:00", "2026-11-23T15:30:00+09:00"], ["2026-11-22T23:00:00+09:00", "2026-11-23T14:30:00+09:00"]]) {
      const inserted = (await db.query("insert into public.schedule_blocks(user_id,title,tone,starts_at,ends_at) values ($1,'다른 일정','study',$2,$3) returning id", [owner, start, end])).rows[0];
      await assert.rejects(() => restoreRecurringOccurrence(client(), deletion.id), /해당 시간에 다른 일정/);
      await assert.rejects(() => db.query("select public.restore_recurring_occurrence($1)", [deletion.id]), (error) => error.code === "23P01" && error.detail === "recurring_occurrence_restore_conflict");
      assert.equal(await count("from public.recurring_event_exceptions where id=$1", [deletion.id]), 1);
      assert.equal(await count("from public.schedule_blocks where id=$1", [original.id]), 0);
      assert.equal(await count("from public.schedule_blocks where id=$1", [inserted.id]), 1);
      await deleteScheduleBlockById(client(), inserted.id);
    }
    // An event starting at the restored event's end is not an overlap.
    const touching = (await db.query("insert into public.schedule_blocks(user_id,title,tone,starts_at,ends_at) values ($1,'인접 일정','personal','2026-11-23T15:00:00+09:00','2026-11-23T16:00:00+09:00') returning id", [owner])).rows[0];
    await restoreRecurringOccurrence(client(), deletion.id);
    assert.equal((await blockFor(otherRoutine, "2026-11-23")).id, original.id);
    await deleteScheduleBlockById(client(), touching.id);
  });
  await check("restore with p_allow_overlap brings back the occurrence next to an overlapping event", async () => {
    const original = await blockFor(otherRoutine, "2026-11-30");
    const deletion = await deleteRecurringOccurrence(client(), original);
    const inserted = (await db.query("insert into public.schedule_blocks(user_id,title,tone,starts_at,ends_at) values ($1,'옮길 공부','study',$2,$3) returning id", [owner, original.startsAt, original.endsAt])).rows[0];
    await assert.rejects(() => db.query("select public.restore_recurring_occurrence($1)", [deletion.id]), (error) => error.code === "23P01");
    await db.query("select public.restore_recurring_occurrence($1, true)", [deletion.id]);
    assert.equal((await blockFor(otherRoutine, "2026-11-30")).id, original.id);
    assert.equal(await count("from public.recurring_event_exceptions where id=$1", [deletion.id]), 0);
    assert.equal(await count("from public.schedule_blocks where id=$1", [inserted.id]), 1);
    await deleteScheduleBlockById(client(), inserted.id);
  });
  await check("an event owned by another user does not block restoration", async () => {
    const original = await blockFor(otherRoutine, "2026-11-16");
    const deletion = await deleteRecurringOccurrence(client(), original);
    await asUser(other);
    const foreign = (await db.query("insert into public.schedule_blocks(user_id,title,tone,starts_at,ends_at) values ($1,'다른 사용자','personal',$2,$3) returning id", [other, original.startsAt, original.endsAt])).rows[0];
    await asUser(owner);
    await restoreRecurringOccurrence(client(), deletion.id);
    assert.equal((await blockFor(otherRoutine, "2026-11-16")).id, original.id);
    await asUser(other);
    await deleteScheduleBlockById(client(), foreign.id);
    await asUser(owner);
  });
  await check("AI placement and re-placement can use the freed slot only on the excluded date", async () => {
    for (const [date, expected] of [["2026-11-16", true], ["2026-11-30", false]]) {
      const rows = (await db.query("select starts_at,ends_at from public.schedule_blocks where routine_id=$1", [routine])).rows;
      const result = placeStudyBlocks({
        semester: { startDate: date, endDate: date }, today: date,
        fixedBlocks: rows.map((b) => ({ startsAt: b.starts_at, endsAt: b.ends_at })),
        tasks: [{ id: "new-or-rebalanced", courseId: course, title: "공부", dueDate: date, gradeWeight: 50, estimatedMinutes: 60 }],
        dailyMaxMinutes: 180,
        preferredWindows: [{ weekday: 1, startTime: "10:00", endTime: "12:00" }],
      });
      assert.ok(result.placed.length);
      const atTen = new Date(result.placed[0].startsAt).getTime() === new Date(`${date}T10:00:00+09:00`).getTime();
      assert.equal(atTen, expected);
    }
  });
  await check("moving a remaining occurrence into an excluded day fails visibly", async () => {
    const remaining = await blockFor(routine, "2026-11-30");
    await assert.rejects(() => db.query("update public.schedule_blocks set starts_at='2026-11-16T10:00:00+09:00' where id=$1", [remaining.id]), /삭제된 반복 일정/);
    assert.ok(await blockFor(routine, "2026-11-30"));
  });
  await check("current main availability and rebalance functions respect the exception", async () => {
    const rows = (await db.query("select id,starts_at,ends_at from public.schedule_blocks where routine_id=$1", [routine])).rows;
    const allBlocks = rows.map((b) => ({ id: b.id, startsAt: b.starts_at, endsAt: b.ends_at }));
    const capacities = [];
    for (const [date, freed] of [["2026-11-16", true], ["2026-11-30", false]]) {
      const now = `${date}T10:00:00+09:00`;
      const daySemester = { startDate: date, endDate: date };
      const capacity = calculateAvailableStudyTime({ semester: daySemester, now, fixedBlocks: allBlocks, tasks: [], dailyMaxMinutes: 10000 });
      capacities.push(capacity[date]);
      const result = planStudyBlockMoves({
        semester: daySemester, now, allBlocks, dailyMaxMinutes: 180,
        blocksToMove: [{ id: "move", title: "재배치", tone: "study", status: "scheduled", isLocked: false,
          courseId: course, startsAt: `${date}T14:00:00+09:00`, endsAt: `${date}T15:00:00+09:00`, deadlineAt: null }],
      });
      assert.equal(result.stuckBlockIds.length, 0);
      assert.equal(result.moves.length, 1);
      assert.equal(Date.parse(result.moves[0].placed[0].startsAt) === Date.parse(now), freed);
    }
    assert.ok(capacities[0] > capacities[1], "exception date must have more available minutes");
  });
  await check("external imports retain their sync behavior and cannot use native exceptions", async () => {
    await saveScheduleBlocks(client(), [{ user_id: owner, routine_id: routine, calendar_import_id: importId, tone: "routine", title: "가져온 일정", starts_at: "2026-11-16T10:00:00+09:00", ends_at: "2026-11-16T12:00:00+09:00" }]);
    await deleteRecurringOccurrence(client(), selected);
    const imported = (await loadScheduleBlocks(client(), { from: "2026-11-16", to: "2026-11-16" })).find((b) => b.calendarImportId === importId);
    assert.ok(imported);
    assert.equal(recurringSeriesForBlock(imported), null);
    await assert.rejects(() => deleteRecurringOccurrence(client(), imported), /반복 일정을 찾을 수 없어요/);
    await deleteScheduleBlockById(client(), imported.id);
  });
  await check("entire class series deletion preserves course, assignments and study blocks", async () => {
    await db.query("insert into public.assignments(course_id,title) values ($1,'보존 과제')", [course]);
    await saveScheduleBlocks(client(), [{ user_id: owner, course_id: course, tone: "study", title: "보존 공부", starts_at: "2026-11-30T16:00:00+09:00", ends_at: "2026-11-30T17:00:00+09:00", is_locked: true, exam_kind: "midterm", status: "completed", completion_method: "manual" }]);
    await deleteRecurringSeries(client(), await blockFor(course, "2026-11-30"));
    assert.equal(await count("from public.recurring_event_exceptions where course_id=$1", [course]), 0);
    await restoreRecurringOccurrence(client(), classDeletion.id);
    assert.equal(await count("from public.schedule_blocks where course_id=$1 and tone='class'", [course]), 0);
    assert.equal(await count("from public.course_meetings where course_id=$1", [course]), 0);
    assert.equal(await count("from public.courses where id=$1", [course]), 1);
    assert.equal(await count("from public.assignments where course_id=$1", [course]), 1);
    assert.equal(await count("from public.schedule_blocks where course_id=$1 and tone='study'", [course]), 1);
    const study = (await loadScheduleBlocks(client(), { from: "2026-11-30", to: "2026-11-30" })).find((b) => b.title === "보존 공부");
    assert.equal(study.isLocked, true);
    assert.equal(study.examKind, "midterm");
    assert.equal(study.status, "completed");
    assert.equal(await count("from public.schedule_blocks where course_id=$1 and completion_method='manual'", [course]), 1);
  });
  await check("existing entire routine deletion also cascades its exceptions", async () => {
    await deleteRecurringSeries(client(), await blockFor(routine, "2026-11-30"));
    await restoreRecurringOccurrence(client(), selectedDeletion.id);
    assert.equal(await count("from public.routines where id=$1", [routine]), 0);
    assert.equal(await count("from public.routine_meetings where routine_id=$1", [routine]), 0);
    assert.equal(await count("from public.schedule_blocks where routine_id=$1", [routine]), 0);
    assert.equal(await count("from public.recurring_event_exceptions where routine_id=$1", [routine]), 0);
  });
  await check("ordinary event deletion is unchanged", async () => {
    await saveScheduleBlocks(client(), [{ user_id: owner, tone: "personal", title: "일반 일정", starts_at: "2026-11-16T13:00:00+09:00", ends_at: "2026-11-16T14:00:00+09:00" }]);
    const ordinary = (await loadScheduleBlocks(client(), { from: "2026-11-16", to: "2026-11-16" })).find((b) => b.title === "일반 일정");
    assert.equal(recurringSeriesForBlock(ordinary), null);
    await deleteScheduleBlockById(client(), ordinary.id);
    assert.equal(await count("from public.schedule_blocks where id=$1", [ordinary.id]), 0);
  });
  console.log(`${passed} recurring exception integration scenarios passed`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => db.close());
