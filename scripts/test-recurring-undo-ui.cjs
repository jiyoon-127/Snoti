/* eslint-disable @typescript-eslint/no-require-imports -- Standalone browser regression runner. */
// Real React pages/provider/components in headless Chrome/Edge. Only navigation
// and the Supabase transport are replaced; no account or service DB is accessed.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const { webpack } = require("next/dist/compiled/webpack/webpack");
const root = path.resolve(__dirname, "..");
const directory = path.join(root, ".next", `recurring-undo-ui-${process.pid}`);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function run() {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "loader.cjs"), `module.exports = function(source) { return require(${JSON.stringify(require.resolve("typescript"))}).transpileModule(source, { compilerOptions: { module: 99, target: 9, jsx: 4 } }).outputText; };`);
  fs.writeFileSync(path.join(directory, "navigation.ts"), `export function useRouter() { return { push: (path) => window.dispatchEvent(new CustomEvent("navigate", {detail:path})) }; }`);
  fs.writeFileSync(path.join(directory, "client.ts"), `
    const date = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const original = {id:"occurrence",user_id:"user",title:"동아리",tone:"routine",routine_id:"routine",course_id:null,assignment_id:null,
      starts_at:date+"T10:00:00+09:00",ends_at:date+"T12:00:00+09:00",is_ai_placed:false,is_locked:false,status:"scheduled",
      calendar_import_id:null,placement_reasons:null,courses:null,duplicate_assignment:null};
    export const state = window.testDb = {date,original,rows:[original],snapshot:null,restoreCalls:0,failRestore:false,failCancel:false};
    export function createClient() { return {
      auth:{getUser:async()=>({data:{user:{id:"user"}}})},
      rpc:async(name,args)=>{
        if(name==="cancel_recurring_occurrence") {
          if(state.failCancel) return {error:{message:"삭제 실패 테스트"},data:null};
          state.snapshot ??= {id:"exception",blocks:[...state.rows]}; state.rows=[];
          return {data:state.snapshot,error:null};
        }
        if(name==="restore_recurring_occurrence") {
          state.restoreCalls++; await new Promise(done=>setTimeout(done,150));
          if(state.failRestore) return {error:{code:"23P01",message:"해당 시간에 다른 일정이 있어 되돌릴 수 없어요. 겹치는 일정을 옮긴 뒤 다시 시도해주세요."},data:null};
          state.rows=state.snapshot?.blocks??state.rows;state.snapshot=null;
          return {error:null,data:null};
        }
        return {error:null,data:null};
      },
      from(table) {
        let filters=[],single=false;
        const q={select(){return q},eq(key,value){filters.push(row=>row[key]===value);return q},
          gte(key,value){filters.push(row=>Date.parse(row[key])>=Date.parse(value));return q},
          lte(key,value){filters.push(row=>Date.parse(row[key])<=Date.parse(value));return q},
          order(){return q},range(){return q},or(){return q},maybeSingle(){single=true;return q},
          then(done){const data=(table==="schedule_blocks"?state.rows:table==="semesters"?[{id:"semester",is_current:true,start_date:date.slice(0,4)+"-01-01",end_date:date.slice(0,4)+"-12-31"}]:[]).filter(row=>filters.every(f=>f(row)));return Promise.resolve({data:single?data[0]??null:data,error:null}).then(done)}
        };return q;
      }
    }; }
  `);
  fs.writeFileSync(path.join(directory, "fixture.tsx"), `
    import { Suspense, useEffect, useState } from "react";
    import { createRoot } from "react-dom/client";
    import { state } from "./client";
    import CalendarLayout from "@/app/(main)/home/calendar/layout";
    import CalendarPage from "@/app/(main)/home/calendar/page";
    import DetailPage from "@/app/(main)/home/calendar/block/[blockId]/page";
    const params=Promise.resolve({blockId:"occurrence"});
    const search=Promise.resolve({date:state.date});
    function App() {
      const [route,setRoute]=useState("/home/calendar/block/occurrence");
      useEffect(()=>{const listener=e=>setRoute(e.detail);window.addEventListener("navigate",listener);return ()=>window.removeEventListener("navigate",listener)},[]);
      const calendar=route.startsWith("/home/calendar");
      return <><button id="leave" onClick={()=>setRoute("/home")}>홈으로</button>
        <button id="return" onClick={()=>setRoute("/home/calendar")}>캘린더로</button>
        <button id="detail" onClick={()=>setRoute("/home/calendar/block/occurrence")}>일정 상세</button>
        {calendar?<CalendarLayout><Suspense fallback={<p>Loading</p>}>
          {route.includes("/block/")?<DetailPage params={params}/>:<CalendarPage searchParams={search}/>}
        </Suspense></CalendarLayout>:<p id="outside">홈</p>}</>;
    }
    createRoot(document.getElementById("root")).render(<App/>);
  `);
  await new Promise((done, reject) => {
    const compiler = webpack({ mode: "development", devtool: false, context: root,
      entry: path.join(directory, "fixture.tsx"), output: { path: directory, filename: "bundle.js" },
      resolve: { extensions: [".tsx", ".ts", ".js"], alias: {
        "@/lib/supabase/client$": path.join(directory, "client.ts"),
        "next/navigation$": path.join(directory, "navigation.ts"), "@": path.join(root, "src"),
      } },
      module: { rules: [{ test: /\.tsx?$/, use: path.join(directory, "loader.cjs") }] },
    });
    compiler.run((error, stats) => compiler.close(() => error || stats.hasErrors()
      ? reject(error ?? new Error(stats.toString({ all: false, errors: true }))) : done()));
  });
  const server = http.createServer((req, res) => {
    if (req.url === "/api/calendar/google") {res.setHeader("Content-Type","application/json");res.end(JSON.stringify({connected:false,configured:true}));}
    else if (req.url === "/bundle.js") { res.setHeader("Content-Type", "text/javascript"); res.end(fs.readFileSync(path.join(directory, "bundle.js"))); }
    else res.end('<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:sans-serif;margin:12px}button{min-height:44px}button:disabled{opacity:.5}.opacity-50{opacity:.5}.line-through{text-decoration:line-through}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const executable = process.env.CHROME_PATH ?? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((file) => fs.existsSync(file));
  if (!executable) { server.close(); throw new Error("Set CHROME_PATH to Chrome/Edge."); }
  const profile = path.join(directory, "chrome");
  const browser = spawn(executable, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
  let socket;
  try {
    const activePort = path.join(profile, "DevToolsActivePort");
    for (let i = 0; i < 100 && !fs.existsSync(activePort); i++) await pause(100);
    const port = fs.readFileSync(activePort, "utf8").split("\n")[0];
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?http://127.0.0.1:${server.address().port}`, { method: "PUT" })).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, reject) => { socket.onopen = done; socket.onerror = reject; });
    let id = 0;
    const pending = new Map();
    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (pending.has(data.id)) {
        const task = pending.get(data.id); pending.delete(data.id);
        if (data.error) task.reject(new Error(data.error.message));
        else task.done(data.result);
      }
    };
    const cdp = (method, params = {}) => new Promise((done, reject) => { const key = ++id; pending.set(key, { done, reject }); socket.send(JSON.stringify({ id: key, method, params })); });
    const evaluate = async (expression) => {
      const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    const waitFor = async (expression) => {
      for (let attempt = 0; attempt < 100; attempt++) { if (await evaluate(expression)) return; await pause(50); }
      throw new Error(`Timed out: ${expression}`);
    };
    const click = async (selector) => {
      await waitFor(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
      await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await pause(50);
    };
    const clickText = async (text) => {
      const expression = `Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
      await waitFor(`Boolean(${expression})`);
      await evaluate(`${expression}.click()`);
      await pause(50);
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await waitFor('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.includes("일정만 삭제"))');
    assert.equal(await evaluate('document.body.textContent.includes("다른 날짜의 반복 일정은 그대로 유지돼요")'), true);
    assert.equal(await evaluate('document.body.textContent.includes("반복 일정 전체 삭제…")'), true);
    await clickText("반복 일정 전체 삭제…");
    assert.equal(await evaluate('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="전체 삭제")'), true);
    await clickText("취소");
    await evaluate('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("일정만 삭제")).click()');
    await clickText("이 날짜만 삭제");
    await waitFor('Boolean(document.querySelector("[data-deleted-block]"))');
    assert.equal(await evaluate('window.testDb.rows.length'), 0);
    assert.equal(await evaluate('Boolean(document.querySelector("[data-deleted-block] .opacity-50"))'), true);
    assert.equal(await evaluate('document.body.textContent.includes("이 시간은 비어 있어요")'), true);
    await clickText("주");
    assert.equal(await evaluate('Boolean(document.querySelector("[data-deleted-block]"))'), true);
    await clickText("월");
    assert.equal(await evaluate('Boolean(document.querySelector("[data-deleted-block]"))'), true);
    await clickText("일");

    await evaluate('window.testDb.failRestore=true');
    await click('[data-deleted-block] button');
    assert.equal(await evaluate('document.querySelector("[data-deleted-block] button").disabled'), true);
    await waitFor('Boolean(document.querySelector("[role=dialog]"))');
    assert.equal(await evaluate('document.querySelector("[role=dialog]").textContent.includes("이 시간에 다른 일정")'), true);
    await clickText("취소");
    assert.equal(await evaluate('Boolean(document.querySelector("[data-deleted-block]"))'), true);
    await evaluate('window.testDb.failRestore=false');
    await click('[data-deleted-block] button');
    await evaluate('document.querySelector("[data-deleted-block] button").click()');
    await waitFor('!document.querySelector("[data-deleted-block]") && window.testDb.rows.length===1');
    assert.equal(await evaluate('window.testDb.restoreCalls'), 2, "double click while pending must not send a second restore");

    await click("#detail");
    await waitFor('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.includes("일정만 삭제"))');
    await evaluate('window.testDb.failCancel=true;Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("일정만 삭제")).click()');
    await clickText("이 날짜만 삭제");
    await waitFor('document.body.textContent.includes("삭제 실패 테스트")');
    assert.equal(await evaluate('window.testDb.rows.length'), 1);
    await evaluate('window.testDb.failCancel=false');
    await clickText("이 날짜만 삭제");
    await waitFor('Boolean(document.querySelector("[data-deleted-block]"))');
    await click("#leave");
    await click("#return");
    await waitFor('document.body.textContent.includes("오늘은 등록된 일정이 없어요")');
    assert.equal(await evaluate('Boolean(document.querySelector("[data-deleted-block]"))'), false);
    assert.equal(await evaluate('window.testDb.rows.length'), 0, "leaving removes the UI log, not the saved exception");
    await evaluate('window.testDb.rows=[{...window.testDb.original,google_external:true,tone:"personal",routine_id:null,title:"[Google] 세미나",is_locked:true}]');
    await click("#detail");
    await waitFor('document.body.textContent.includes("Google Calendar에서 수정")');
    assert.equal(await evaluate('document.body.textContent.includes("일정만 삭제")'),false);
    await click("#return");
    await waitFor('document.body.textContent.includes("[Google] 세미나")');
    console.log("PASS: Google busy event is visible and read-only (390px viewport)");
    console.log("PASS: actual detail/day/week/month pages, explicit date-only action, faded placeholder, undo, failure/retry, duplicate clicks, calendar-exit lifetime (390px viewport)");
  } finally {
    socket?.close(); browser.kill(); server.closeAllConnections(); server.close(); await pause(500);
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  const expected = path.resolve(root, ".next");
  if (directory.startsWith(expected + path.sep)) fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
