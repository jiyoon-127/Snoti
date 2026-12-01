/* eslint-disable @typescript-eslint/no-require-imports */
// Exercise the real tutorial in local headless Chrome, with auth/navigation stubs only.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const { webpack } = require("next/dist/compiled/webpack/webpack");
const root = path.resolve(__dirname, "..");
const directory = path.join(root, ".next", `tutorial-ui-${process.pid}`);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function run() {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, "loader.cjs"), `module.exports = function(source) { return require(${JSON.stringify(require.resolve("typescript"))}).transpileModule(source, { compilerOptions: { module: 99, target: 9, jsx: 4 } }).outputText; };`);
  fs.writeFileSync(path.join(directory, "navigation.ts"), `
    import { useSyncExternalStore } from "react";
    window.testPath = "/home";
    window.navigate = (value) => { window.testPath=value; window.dispatchEvent(new Event("test-navigation")); };
    export function usePathname() { return useSyncExternalStore((cb) => { window.addEventListener("test-navigation",cb); return () => window.removeEventListener("test-navigation",cb); }, () => window.testPath); }
  `);
  fs.writeFileSync(path.join(directory, "auth.ts"), `
    const listeners = new Set();
    window.testUser = "alice";
    window.changeUser = (user) => { window.testUser = user; listeners.forEach(cb => cb("SIGNED_IN",user ? {user:{id:user}} : null)); };
    export function createClient() { return {auth:{onAuthStateChange(cb) { listeners.add(cb); queueMicrotask(() => { if(listeners.has(cb)) cb("INITIAL_SESSION",window.testUser ? {user:{id:window.testUser}} : null); }); return {data:{subscription:{unsubscribe(){listeners.delete(cb);}}}}; }}}; }
  `);
  fs.writeFileSync(path.join(directory, "fixture.tsx"), `
    import { useState } from "react";
    import { createRoot } from "react-dom/client";
    import { usePathname } from "next/navigation";
    import { AppTutorial } from "@/components/features/tutorial/AppTutorial";
    import { requestTutorialReplay } from "@/lib/tutorial";
    window.actions = 0;
    function App() {
      const route = usePathname();
      const [ready, setReady] = useState(false);
      const [schedule, setSchedule] = useState(true);
      window.ready = setReady;
      window.showSchedule = setSchedule;
      const action = () => { window.actions++; };
      return <div className="flex h-full flex-col">
        {route === "/home" ? <>
          <main className="min-h-0 flex-1 overflow-y-auto px-4" data-tutorial-ready={ready ? "true" : undefined}>
            <h1 className="py-6 text-xl font-bold">Snoti</h1>
            <div style={{height:260}}>오늘의 컨디션</div>
            {schedule && <button data-tutorial="schedule" onClick={action} className="w-full rounded-xl bg-sky-50 p-3">오늘의 일정 · 캘린더</button>}
            <div style={{height:380}}>오늘은 등록된 일정이 없어요</div>
            <button data-tutorial="focus" onClick={action} className="w-full rounded-xl bg-sky-50 py-3">바로 집중하기</button>
            <div style={{height:300}}>다가오는 과제</div>
          </main>
          <button data-tutorial="quick-add" onClick={action} className="fixed bottom-24 right-6 h-14 w-14 rounded-full bg-sky-500 text-white">+</button>
          <nav className="flex shrink-0 justify-around border-t bg-white py-3 dark:bg-slate-900">
            <button onClick={action}>친구</button><button onClick={action}>홈</button>
            <button data-tutorial="semester" onClick={action} className="px-4 py-1.5">학기</button>
            <button data-tutorial="report" onClick={action} className="px-4 py-1.5">리포트</button>
          </nav>
        </> : <button id="replay" onClick={() => {requestTutorialReplay(); window.navigate("/home");}}>튜토리얼 다시 보기</button>}
        <AppTutorial />
      </div>;
    }
    createRoot(document.getElementById("root")).render(<App/>);
  `);
  const css = await require("postcss")([require("@tailwindcss/postcss")({ base: root })]).process(fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") });
  fs.writeFileSync(path.join(directory, "styles.css"), css.css);
  await new Promise((done, reject) => {
    const compiler = webpack({ mode: "development", devtool: false, context: root,
      entry: path.join(directory, "fixture.tsx"), output: { path: directory, filename: "bundle.js" },
      resolve: { extensions: [".tsx", ".ts", ".js"], alias: { "@/lib/supabase/client$": path.join(directory,"auth.ts"), "next/navigation$": path.join(directory,"navigation.ts"), "@": path.join(root, "src") } },
      module: { rules: [{ test: /\.tsx?$/, use: path.join(directory, "loader.cjs") }] },
    });
    compiler.run((error, stats) => compiler.close(() => error || stats.hasErrors() ? reject(error ?? new Error(stats.toString({ all: false, errors: true }))) : done()));
  });
  const server = http.createServer((req, res) => {
    const file = req.url === "/bundle.js" ? "bundle.js" : req.url === "/styles.css" ? "styles.css" : null;
    if (file) { res.setHeader("Content-Type", file.endsWith("css") ? "text/css" : "text/javascript"); res.end(fs.readFileSync(path.join(directory, file))); }
    else res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><style>html,body,#root{height:100%;margin:0}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const chromePath = process.env.CHROME_PATH ?? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((file) => fs.existsSync(file));
  if (!chromePath) throw new Error("Set CHROME_PATH to a local Chrome or Edge executable.");
  const profile = path.join(directory, "chrome");
  const browser = spawn(chromePath, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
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
    socket.onmessage = (event) => { const data = JSON.parse(event.data); if (pending.has(data.id)) { const { done, reject } = pending.get(data.id); pending.delete(data.id); if (data.error) reject(new Error(data.error.message)); else done(data.result); } };
    const cdp = (method, params = {}) => new Promise((done, reject) => { const key = ++id; pending.set(key, { done, reject }); socket.send(JSON.stringify({ id: key, method, params })); });
    const evaluate = async (expression) => {
      const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    const settle = async () => { await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'); await pause(30); };
    const waitFor = async (expression) => { for (let i=0;i<100;i++) { if (await evaluate(expression)) return; await pause(50); } throw new Error(`Timed out: ${expression}`); };
    const click = async (selector) => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); await settle(); };
    const title = () => evaluate('document.querySelector("#tutorial-title")?.textContent');
    const isOpen = () => evaluate('Boolean(document.querySelector("dialog[open]"))');
    const tap = async (selector) => {
      const point = await evaluate(`(() => {const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:"nearest"});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
      await cdp("Input.dispatchTouchEvent", {type:"touchStart",touchPoints:[point]});
      await cdp("Input.dispatchTouchEvent", {type:"touchEnd",touchPoints:[]});
      await settle();
    };
    const checkGeometry = async (key) => {
      const result = await evaluate(`(() => {
        const target=document.querySelector('[data-tutorial="${key}"]').getBoundingClientRect();
        const dialog=document.querySelector("dialog");const mark=dialog.querySelector("button").getBoundingClientRect();
        const card=dialog.querySelector("div").getBoundingClientRect();
        const overlaps=card.left<mark.right&&card.right>mark.left&&card.top<mark.bottom&&card.bottom>mark.top;
        return {marked:mark.left<=target.left&&mark.right>=target.right&&mark.top<=target.top&&mark.bottom>=target.bottom,within:card.left>=0&&card.top>=0&&card.right<=innerWidth+1&&card.bottom<=innerHeight+1,overlaps,modal:dialog.matches(":modal"),focus:dialog.contains(document.activeElement)};
      })()`);
      assert.deepEqual(result,{marked:true,within:true,overlaps:false,modal:true,focus:true}, `Geometry: ${key}`);
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width:390,height:844,deviceScaleFactor:1,mobile:true });
    await cdp("Page.bringToFront");
    await waitFor('Boolean(window.ready)');
    assert.equal(await isOpen(),false,"Wait for home data before starting");
    await evaluate('window.changeUser("alice")');await settle();
    await evaluate('window.ready(true)');
    await waitFor('Boolean(document.querySelector("dialog[open]"))');
    await settle();
    assert.match(await title(), /학기/);
    await checkGeometry("semester");
    if (process.env.TUTORIAL_SCREENSHOT_PATH) {
      const screenshot = await cdp("Page.captureScreenshot", {format:"png"});
      fs.writeFileSync(process.env.TUTORIAL_SCREENSHOT_PATH, Buffer.from(screenshot.data,"base64"));
    }
    await tap('dialog > button');
    assert.match(await title(), /새 과제/);
    await checkGeometry("quick-add");
    await tap('dialog > div > div:last-child > button:last-child');
    assert.match(await title(), /오늘 할 일/);
    await checkGeometry("schedule");
    await evaluate('window.changeUser("alice")');await settle();
    assert.match(await title(), /오늘 할 일/, "Session refresh preserves progress");
    await cdp("Emulation.setDeviceMetricsOverride", {width:844,height:390,deviceScaleFactor:1,mobile:true});
    await settle();await checkGeometry("schedule");
    await cdp("Emulation.setDeviceMetricsOverride", {width:390,height:844,deviceScaleFactor:1,mobile:true});
    await settle();await checkGeometry("schedule");
    await click('dialog > div > div:last-child > button:first-child');
    assert.match(await title(), /새 과제/);
    await tap('dialog > button');
    await tap('#tutorial-description');
    assert.match(await title(), /실제 공부/);
    await checkGeometry("focus");
    await tap('dialog > button');
    assert.match(await title(), /리포트/);
    await checkGeometry("report");
    await tap('dialog > div > div:last-child > button:last-child');
    assert.equal(await isOpen(),false);
    assert.equal(await evaluate('window.actions'),0,"Tutorial taps must not execute real actions");
    assert.equal(await evaluate('localStorage.getItem("snoti:tutorial:v1:alice")'),"done");

    await evaluate('window.navigate("/settings")');await settle();
    await evaluate('window.navigate("/home")');await settle();
    assert.equal(await isOpen(),false,"Completed tutorial stays dismissed");
    await evaluate('window.navigate("/settings")');await settle();
    await click("#replay");
    await waitFor('Boolean(document.querySelector("dialog[open]"))');await settle();
    assert.match(await title(), /학기/);
    await cdp("Input.dispatchKeyEvent", {type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
    assert.equal(await evaluate('document.querySelector("dialog").contains(document.activeElement)'),true,"Focus stays in modal");
    await cdp("Input.dispatchKeyEvent", {type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    await cdp("Input.dispatchKeyEvent", {type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});await settle();
    assert.equal(await isOpen(),false,"Escape skips tutorial");

    await evaluate('window.changeUser("bob")');await settle();
    assert.equal(await isOpen(),true,"Each account gets its own tutorial");
    await evaluate('window.changeUser(null)');await settle();
    assert.equal(await isOpen(),false,"Sign-out closes tutorial");
    await evaluate('window.changeUser("bob")');await settle();
    await tap('dialog > div > div:first-child > button');
    assert.equal(await evaluate('localStorage.getItem("snoti:tutorial:v1:bob")'),"done");

    // Missing schedule (e.g. failed data load) must not leave an invisible blocking overlay.
    await evaluate('window.showSchedule(false)');await settle();
    await evaluate('window.changeUser("carol")');await settle();
    assert.match(await evaluate('document.querySelector("dialog").textContent'),/1 \/ 4/);
    await tap('dialog > button');await tap('dialog > button');
    assert.match(await title(),/실제 공부/);
    await evaluate('window.navigate("/settings")');await settle();
    assert.equal(await isOpen(),false,"Route changes close the modal");

    // Check every target in a narrow phone, landscape, desktop, and dark mode.
    await evaluate('window.showSchedule(true)');
    for (const [width,height] of [[320,568],[844,390],[1280,800]]) {
      await cdp("Emulation.setDeviceMetricsOverride", {width,height,deviceScaleFactor:1,mobile:width<900});
      await evaluate('document.documentElement.classList.add("dark")');
      await click("#replay");await waitFor('Boolean(document.querySelector("dialog[open]"))');await settle();
      for (const key of ["semester","quick-add","schedule","focus","report"]) {
        await checkGeometry(key);
        // Buttons remain reachable even when the card needs its own scrolling area.
        await tap('dialog > div > div:last-child > button:last-child');
      }
      assert.equal(await isOpen(),false);
      await evaluate('window.navigate("/settings")');await settle();
    }
    // Storage failure should leave working controls and a current-tab dismissal fallback.
    await evaluate('Storage.prototype.getItem=function(){throw new Error("blocked")};Storage.prototype.setItem=function(){throw new Error("blocked")};Storage.prototype.removeItem=function(){throw new Error("blocked")};window.changeUser("dana")');
    await click("#replay");await waitFor('Boolean(document.querySelector("dialog[open]"))');await settle();
    await tap('dialog > div > div:first-child > button');
    await evaluate('window.navigate("/settings")');await settle();
    await evaluate('window.navigate("/home")');await settle();
    assert.equal(await isOpen(),false,"Storage failure uses memory fallback");
    console.log("PASS: delayed readiness; five-step touch flow; no accidental actions; previous/skip/Escape; modal focus; completion/replay; account isolation/sign-out; missing target; route cleanup; 320px/landscape/desktop geometry; dark mode; blocked storage");
  } finally {
    socket?.close();browser.kill();server.closeAllConnections();server.close();await pause(500);
  }
}
run().catch((error) => { console.error(error);process.exitCode=1; }).finally(() => {
  if (directory.startsWith(path.join(root,".next")+path.sep)) fs.rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:200});
});
