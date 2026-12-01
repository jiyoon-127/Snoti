/* eslint-disable @typescript-eslint/no-require-imports -- Railway에서 따로 도는 Node 서버(CommonJS) */
// 강의계획서 변환 서버 (작업명세서 #27) — 한글(.hwp/.hwpx)·워드(.doc/.docx)·PPT(.ppt/.pptx)를 PDF로 바꾼다.
// Snoti 본 앱(Vercel)은 LibreOffice를 돌릴 수 없어서, 변환만 이 서버(Railway, Docker)가 맡는다.
//
//   POST /convert   헤더 x-converter-token: 비밀 토큰, x-file-ext: ".hwp" 등 / 본문: 파일 내용 그대로
//                   → 200 application/pdf
//   GET  /health    → ok
//
// 외부 패키지 없이 Node 기본 기능만 쓴다. 받은 파일은 변환이 끝나면 바로 지우고, 파일 이름·내용은 로그에 남기지 않는다.
const http = require("node:http");
const { execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const ALLOWED_EXTENSIONS = new Set([".hwp", ".hwpx", ".doc", ".docx", ".ppt", ".pptx"]);
const MAX_BYTES = 20 * 1024 * 1024; // Snoti 업로드 한도와 같다
const CONVERT_TIMEOUT_MS = 45_000; // Snoti 쪽 API 제한 시간(60초) 안에 답하도록
const MAX_WAITING = 3; // 변환은 한 번에 하나씩 — 기다리는 요청이 이보다 많으면 바로 "잠시 후 다시"

let running = Promise.resolve();
let waiting = 0;

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

function isValidToken(given) {
  const expected = process.env.CONVERTER_TOKEN;
  if (!expected || typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      // 너무 크면 더 모으지 않고 버리기만 한다(연결을 끊으면 413 답이 전달되지 않는다).
      if (size <= MAX_BYTES) chunks.push(chunk);
    });
    req.on("end", () => {
      if (size > MAX_BYTES) reject(Object.assign(new Error("too large"), { status: 413 }));
      else resolve(Buffer.concat(chunks));
    });
    req.on("error", reject);
  });
}

function runSoffice(args) {
  return new Promise((resolve, reject) => {
    execFile("soffice", args, { timeout: CONVERT_TIMEOUT_MS }, (error) => (error ? reject(error) : resolve()));
  });
}

async function convertToPdf(buffer, ext) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "conv-"));
  try {
    // 받은 파일 이름은 쓰지 않고 고정 이름으로 저장한다(명령어에 사용자 입력이 들어가지 않게).
    const input = path.join(dir, `input${ext}`);
    await fs.writeFile(input, buffer);
    // 요청마다 LibreOffice 설정 폴더를 따로 써야 서로 잠기지 않는다.
    await runSoffice([
      `-env:UserInstallation=file://${dir}/profile`,
      "--headless",
      "--convert-to",
      "pdf",
      "--outdir",
      dir,
      input,
    ]);
    return await fs.readFile(path.join(dir, "input.pdf"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, "ok", "text/plain");
  if (req.method !== "POST" || req.url !== "/convert") return send(res, 404, { error: "not found" });
  if (!isValidToken(req.headers["x-converter-token"])) return send(res, 401, { error: "unauthorized" });

  const ext = String(req.headers["x-file-ext"] ?? "").toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) return send(res, 400, { error: "unsupported type" });
  if (Number(req.headers["content-length"]) > MAX_BYTES) return send(res, 413, { error: "too large" });
  if (waiting >= MAX_WAITING) return send(res, 503, { error: "busy" });

  let buffer;
  try {
    buffer = await readBody(req);
  } catch (error) {
    return send(res, error.status ?? 400, { error: "bad body" });
  }
  if (buffer.length === 0) return send(res, 400, { error: "file required" });

  waiting += 1;
  const job = running.then(() => convertToPdf(buffer, ext));
  running = job.catch(() => {});
  try {
    const pdf = await job;
    send(res, 200, pdf, "application/pdf");
  } catch (error) {
    console.error("convert failed:", error.killed ? "timeout" : error.code ?? "error");
    send(res, 500, { error: "convert failed" });
  } finally {
    waiting -= 1;
  }
});

server.listen(Number(process.env.PORT) || 8080);
