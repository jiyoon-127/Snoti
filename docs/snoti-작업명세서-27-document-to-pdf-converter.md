# 작업명세서 #27 — 문서(PPTX/DOCX/HWP) → PDF/이미지 변환 서비스

> 처음 작성할 때는 #17로 적었지만, docs에 이미 #17(인앱 피드백 루프)이 있어서 #27로 저장했다.
> 상태: **배포·켜짐** (2026-12-01, Railway `snoti-production.up.railway.app` + Vercel 환경변수). 실제 .hwp 시험·참가자 개인정보 공지는 아직. 맨 아래 "구현 메모"가 실제 코드 기준이다 — 4·5절 코드와 다르다.

## 1. 목적

강의계획서가 PDF/사진/캡처 외에 **PPT, Word, 한글(HWP/HWPX)** 로 오는 경우가 있다. 이를 PDF로 바꾼 뒤 기존 `src/lib/syllabus/extract.ts` 파이프라인(PDF 분석)에 그대로 태운다. 이미지가 필요하면 PDF → PNG까지 변환한다.

## 2. 사용하는 오픈소스

| 도구 | 역할 | 라이선스 |
|---|---|---|
| LibreOffice (headless) | PPTX/DOCX → PDF | MPL 2.0 |
| H2Orestart (github.com/ebandal/H2Orestart) | LibreOffice에 HWP/HWPX 읽기 추가 (Java 8+ 필요) | GPL-3.0 |
| poppler-utils (`pdftoppm`) | PDF → PNG/JPG | GPL |

## 3. 구조 (중요)

Snoti는 Vercel(서버리스)에 배포되므로 **LibreOffice를 Next.js API Route 안에서 돌릴 수 없다** (용량/실행시간 제한). 그래서 변환만 담당하는 **별도 Docker 서비스**를 Railway에 올리고, Next.js는 HTTP로 호출한다.

```
[브라우저] → Next.js /api/convert → [Railway: converter 서비스] → PDF/PNG
                                  ↘ 받은 PDF를 기존 /api/syllabus/analyze 로 전달
```

## 4. 변환 서비스 코드 (`converter/` 폴더, 신규)

### `converter/Dockerfile`

```dockerfile
FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      libreoffice-writer libreoffice-impress libreoffice-java-common \
      libreoffice-h2orestart default-jre-headless \
      poppler-utils \
      fonts-noto-cjk fonts-nanum \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server.js ./

ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.js"]
```

> `libreoffice-h2orestart`는 Debian trixie / Ubuntu noble(universe) 패키지다. bookworm 이미지에서 패키지를 못 찾으면 베이스 이미지를 `node:20-trixie-slim`으로 바꾸거나, H2Orestart GitHub Release의 `.oxt`를 받아 `unopkg add --shared`로 설치한다.

### `converter/package.json`

```json
{
  "name": "snoti-converter",
  "private": true,
  "type": "commonjs",
  "dependencies": {
    "express": "^4.19.2",
    "multer": "^1.4.5-lts.1"
  }
}
```

### `converter/server.js`

```js
const express = require("express");
const multer = require("multer");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const run = promisify(execFile);
const ALLOWED = new Set([".pptx", ".ppt", ".docx", ".doc", ".hwp", ".hwpx"]);
const MAX_MB = 30;

const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: MAX_MB * 1024 * 1024 },
});
const app = express();

// 동시에 soffice를 여러 개 띄우면 느려지고 불안정하므로 순차 처리
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn, fn));

app.get("/health", (_req, res) => res.send("ok"));

// POST /convert?format=pdf|png   (multipart, field name: file)
app.post("/convert", upload.single("file"), (req, res) => {
  const token = req.header("x-converter-token");
  if (!process.env.CONVERTER_TOKEN || token !== process.env.CONVERTER_TOKEN) {
    return res.status(401).json({ error: "unauthorized" });
  }
  if (!req.file) return res.status(400).json({ error: "file required" });

  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!ALLOWED.has(ext)) {
    fs.rm(req.file.path, { force: true });
    return res.status(400).json({ error: `unsupported type: ${ext}` });
  }
  const format = req.query.format === "png" ? "png" : "pdf";

  enqueue(async () => {
    const id = crypto.randomUUID();
    const dir = path.join(os.tmpdir(), `conv-${id}`);
    await fs.mkdir(dir, { recursive: true });
    try {
      // 업로드 파일명은 신뢰하지 않고, 확장자만 살려서 고정 이름으로 복사
      const input = path.join(dir, `input${ext}`);
      await fs.rename(req.file.path, input);

      // 요청마다 별도 프로필 → 동시 실행/잠금 충돌 방지
      await run(
        "soffice",
        [
          `-env:UserInstallation=file://${dir}/profile`,
          "--headless",
          "--convert-to",
          "pdf",
          "--outdir",
          dir,
          input,
        ],
        { timeout: 90_000 }
      );
      const pdf = path.join(dir, "input.pdf");

      if (format === "pdf") {
        res.type("application/pdf").send(await fs.readFile(pdf));
        return;
      }

      // PNG: 페이지별 이미지를 JSON(base64) 배열로 반환
      await run("pdftoppm", ["-png", "-r", "130", pdf, path.join(dir, "page")], {
        timeout: 90_000,
      });
      const files = (await fs.readdir(dir)).filter((f) => f.startsWith("page") && f.endsWith(".png")).sort();
      const pages = await Promise.all(
        files.map(async (f) => (await fs.readFile(path.join(dir, f))).toString("base64"))
      );
      res.json({ pages });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "convert failed" });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

app.listen(process.env.PORT || 8080);
```

## 5. Next.js 쪽 연결

### 환경변수 (Vercel)

```
CONVERTER_URL=https://<railway-서비스-도메인>
CONVERTER_TOKEN=<충분히 긴 랜덤 문자열>   # Railway에도 같은 값 설정
```

### `src/lib/convert/toPdf.ts` (신규)

```ts
export async function convertToPdf(file: File): Promise<Buffer> {
  const form = new FormData();
  form.append("file", file);

  const res = await fetch(`${process.env.CONVERTER_URL}/convert?format=pdf`, {
    method: "POST",
    headers: { "x-converter-token": process.env.CONVERTER_TOKEN! },
    body: form,
  });
  if (!res.ok) throw new Error(`convert failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
```

### 사용 위치

`src/app/api/syllabus/analyze/route.ts`에서 업로드 파일 확장자가 `.pptx/.docx/.hwp/.hwpx` 등이면 `convertToPdf`로 먼저 PDF로 바꾼 뒤, 기존 PDF 분석 로직에 그대로 넘긴다. (PDF/이미지는 지금처럼 그대로 통과)

## 6. 수용 기준

- [ ] `docker build` 후 `/health`가 `ok`를 반환
- [ ] PPTX, DOCX, HWP, HWPX 샘플 각 1개가 PDF로 변환되고 한글이 깨지지 않음
- [ ] `format=png`일 때 페이지 수만큼 이미지가 반환됨
- [ ] 토큰 없이 호출하면 401
- [ ] 지원하지 않는 확장자, 30MB 초과 파일은 거부됨
- [ ] 변환이 끝난 뒤 임시 폴더가 남지 않음
- [ ] 강의계획서 HWP를 올리면 기존 분석 결과 화면까지 이어짐

## 7. 주의할 점

- **HWP는 완벽하지 않음**: H2Orestart는 한컴 공식 엔진이 아니라서 복잡한 표/도형은 레이아웃이 깨질 수 있다. 실제 강의계획서 샘플로 꼭 테스트하고, 깨질 경우 사용자에게 "PDF로 저장해서 올려주세요" 안내를 띄우는 폴백을 둔다.
- **사용자 문서가 서버에 잠깐 올라감**: 변환 후 즉시 삭제하고 로그에 파일 내용/이름을 남기지 않는다. IRB 심의 자료의 개인정보 처리 설명에도 "변환용 임시 처리, 저장하지 않음"을 반영할 것.
- **보안**: 업로드 파일명을 명령어 인자에 직접 쓰지 않는다(위 코드는 고정 이름으로 복사). 토큰 인증 필수. 너무 큰 파일/페이지 수는 제한.
- 변환은 느리다(수 초~수십 초). UI에서 "변환 중" 상태를 보여준다.
- 로컬 개발: `docker build -t snoti-converter ./converter && docker run -p 8080:8080 -e CONVERTER_TOKEN=dev snoti-converter`

---

## 검토 메모 (2026-12-01, 진행 전에 반영할 것)

현재 코드와 맞춰 본 결과, 위 내용을 그대로 넣으면 실패하는 부분이 있다.

### 꼭 고칠 것
1. **시간 초과** — `/api/syllabus/analyze`는 `maxDuration = 60`이고, AI 추출이 이미 최대 52초(`RETRY_BUDGET_MS`)를 쓴다. 5절처럼 analyze 안에서 변환하면 60초를 넘긴다. → 3절 그림대로 **변환을 별도 API(`/api/syllabus/convert`)로 분리**: 업로드 → 변환 API(PDF 받기) → 그 PDF로 기존 analyze 호출.
2. **HWP가 PDF로 오인됨** — analyze 라우트는 `file.type || "application/pdf"`로 종류를 정한다. 브라우저는 .hwp의 type을 빈 문자열로 보내는 경우가 많아, 변환 없이 PDF로 넘어가 실패한다. → **확장자로 판단**.
3. **변환 실패 시 퇴보** — 변환 서버가 멈추면 docx/pptx도 못 올리게 된다. → docx/pptx는 변환 실패 시 **기존 텍스트 추출(mammoth/jszip)로 이어서 분석**, hwp는 "PDF로 저장해서 올려주세요" 안내.

### 고치면 좋은 것
- PNG 변환(poppler, `format=png`)은 빼도 된다 — Gemini가 PDF를 바로 읽는다.
- `multer`는 2.x로 — 1.4.x는 알려진 보안 취약점이 있다.
- 대기열에 상한을 둔다 — 지금은 순차 처리라 동시 업로드가 몰리면 끝없이 밀린다. 너무 밀리면 바로 "잠시 후 다시"(503) 응답.
- `enqueue` 안에서 `mkdir`이 try 밖이라, 실패하면 응답 없이 요청이 멈춘다 → try 안으로.
- 업로드 화면 `accept`에 .hwp/.hwpx(.doc/.ppt) 추가, "한글은 PDF로 내보내기" 안내 문구 수정, "변환 중" 상태 표시.

### 코드 밖에서 정할 것
- **비용**: Railway는 시험용 크레딧 이후 유료(보통 월 $5부터 — 직접 확인). LibreOffice는 메모리를 꽤 써서 최소 사양에선 버거울 수 있다.
- **개인정보**: 강의계획서가 Google 외에 Railway도 거쳐 간다 → 베타 참가자 안내("Google로만 전송")와 IRB 자료 수정 필요.
- **배포**: Railway 계정·배포·`CONVERTER_TOKEN` 설정(Vercel·Railway 양쪽)은 사람이 직접 해야 한다.
- **로컬 시험**: 개발 PC에 Docker가 없다(2026-12-01 기준). Docker Desktop을 설치하면 배포 전에 로컬에서 변환 품질을 확인할 수 있다.

---

## 구현 메모 (2026-12-01, 실제 코드 기준)

### 만든 것
- `converter/server.js`, `converter/Dockerfile` — 변환 서버. express/multer 없이 Node 기본 기능만 쓴다(보안 취약점·의존성 없음).
  파일은 multipart가 아니라 **본문에 파일 그대로**, 확장자는 `x-file-ext` 헤더로 받는다. PDF만 만든다(PNG 변환 뺌).
  한 번에 하나씩 변환하고, 기다리는 요청이 3개를 넘으면 503. 20MB 초과는 413. 변환 제한 45초.
- `src/app/api/syllabus/convert/route.ts` — 로그인 확인 후 변환 서버로 전달(GET은 켜짐 여부만 알려 줌).
- `src/lib/syllabus/convertible.ts` — 변환 대상 확장자(.hwp .hwpx .doc .docx .ppt .pptx).
- 분석 화면(`semester/analyzing`) — 분석 전에 변환, "파일을 PDF로 바꾸는 중이에요" 표시.
  실패하면 .docx/.pptx는 예전 글자 추출로 이어 가고, 한글·옛 형식은 "PDF로 저장해서 올려주세요".
- 업로드 화면 — 변환이 켜져 있을 때만 .hwp/.hwpx/.doc/.ppt 선택 가능, 문구도 그때만 바뀐다.
- 분석 API — 변환 안 된 한글 파일이 오면 PDF로 오인하지 않고 바로 안내.

### 켜고 끄는 법
Vercel 환경변수 `CONVERTER_URL`·`CONVERTER_TOKEN`이 **둘 다 있으면 켜지고, 없으면 예전과 완전히 똑같다.**
→ 코드는 먼저 배포해도 참가자에게 바뀌는 게 없다. 켜는 시점은 개인정보 안내를 고친 뒤로.

### Railway 배포 순서 (사람이 직접)
1. railway.com 가입 → New Project → Deploy from GitHub repo → snoti 저장소 선택.
2. 서비스 Settings → **Root Directory를 `converter`** 로 (그래야 Dockerfile을 찾는다).
3. Variables에 `CONVERTER_TOKEN` = 긴 랜덤 문자열 (예: PowerShell에서 `[guid]::NewGuid().ToString() + [guid]::NewGuid().ToString()`).
4. Settings → Networking → Generate Domain → 주소 복사. 브라우저로 `주소/health`가 `ok`면 성공.
5. Vercel → Settings → Environment Variables에 `CONVERTER_URL`(4번 주소), `CONVERTER_TOKEN`(3번과 같은 값) → Redeploy.
6. 실제 강의계획서 .hwp·.docx·.pptx로 업로드해 보고, 한글이 깨지지 않는지·표가 읽히는지 확인.

### 남은 주의
- Vercel 함수는 요청·응답 크기가 약 4.5MB까지다(분석 API도 같음). 변환된 PDF가 그보다 크면 실패한다 — 강의계획서는 보통 훨씬 작다.
- 메모리: LibreOffice는 수백 MB를 쓴다. Railway에서 메모리 부족으로 꺼지면 사양을 올린다.
- 개인정보: 켜면 강의계획서가 Railway도 거쳐 간다(저장 안 함) → 참가자 공지·IRB 자료 문구 수정 후 켤 것.
