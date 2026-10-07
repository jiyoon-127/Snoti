# 작업 명세서 #18 — 강의계획서 파일 형식 확장 (.docx 지원, .hwp는 조건부)

> 발표 피드백: "강의계획서 파일 형식"을 더 다양하게 지원해야 한다. 한국 대학교 강의계획서는 PDF·사진뿐 아니라 워드(.docx), 한글(.hwp) 파일로도 많이 배포돼요.

## 0. 확인된 현황 (검증 결과)

`src/lib/syllabus/extract.ts`의 `isAllowedImageMediaType`:
```ts
export const ALLOWED_IMAGE_MEDIA_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
```
`extractSyllabusCourse`는 `application/pdf`와 위 이미지 타입만 받고, 그 외 형식은 `지원하지 않는 파일 형식이에요` 에러를 던짐. 업로드 화면(`src/app/(main)/semester/upload/page.tsx`)도 `accept="application/pdf"` / `accept="image/*"`로 파일 선택 자체를 제한하고 있음.

Gemini API(스펙 #16에서 Claude → Gemini로 이미 전환됨, `src/lib/gemini.ts`)는 이미지·PDF는 멀티모달로 바로 읽지만, .docx/.hwp 같은 오피스 문서를 그대로 읽는 기능은 제공하지 않음(모델에 넣기 전에 텍스트를 직접 추출해서 넘겨야 함).

## 1. 범위

**포함:**
1. `.docx` 지원 — 서버에서 텍스트를 추출해 Gemini에 "텍스트"로 전달(이미지/PDF처럼 파일 자체를 보내는 게 아니라, 추출된 텍스트를 프롬프트에 포함)
2. 업로드 화면에서 `.docx` 파일도 선택 가능하도록 `accept` 속성 확장

**포함 안 함 (조건부/보류):**
- **`.hwp` 지원은 이번 라운드에서 보류 권장.** 한글(HWP) 파일 포맷은 바이너리 구조가 복잡하고, 신뢰할 만한 무료 JS/Node 파서가 마땅치 않음(`hwp.js` 같은 라이브러리가 있긴 하지만 최신 HWP 버전·복잡한 서식에서 파싱 실패/텍스트 유실이 잦다고 알려져 있음). 잘못 파싱된 텍스트를 AI에 넘기면 오히려 사용자가 "확인 필요"보다 더 헷갈리는 틀린 결과를 받을 수 있어서, 억지로 지원하기보다 **업로드 화면에 "한글 파일은 PDF로 내보내기 후 업로드해주세요" 안내 문구**를 추가하는 쪽을 권장. (한글 프로그램 자체에 "PDF로 저장" 기능이 있어서 사용자 부담이 크지 않음)
- 이미지 안에 표/그림이 복잡하게 섞인 강의계획서의 인식률 개선 — 범위 밖 (기존 Gemini 멀티모달 성능에 의존)

## 2. 데이터 모델 변경

없음.

## 3. 로직 — `src/lib/syllabus/extract.ts`

### 패키지 추가
`mammoth`(.docx → plain text 추출, 순수 JS, 별도 네이티브 의존성 없어서 Next.js API 라우트에서 쓰기 무난함) 추가.

### `extractSyllabusCourse` 확장
```ts
export const ALLOWED_DOCUMENT_MEDIA_TYPES = [
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
] as const;
```

- `mediaType`이 위 타입이면: `mammoth.extractRawText({ buffer })`로 텍스트 추출 → 이미지/PDF처럼 `inlineData`로 보내는 대신, 추출한 텍스트를 `{ text: extractedText }` part로 Gemini에 전달(시스템 프롬프트·응답 스키마는 그대로 재사용)
- 텍스트 추출 결과가 비어있으면("스캔본을 워드에 붙여넣은 이미지뿐인 문서" 등) `courseName: "확인 필요"`로 떨어지는 기존 fallback 흐름을 그대로 타도록 안내 문구만 프롬프트에 추가 — 별도 에러 처리 불필요

### API 라우트 — `src/app/api/syllabus/analyze/route.ts`
- 파일 확장자/mimeType 판별 로직에 `.docx` mimeType 분기 추가 (현재 이미지/PDF 분기와 같은 구조로 추가하면 됨)

## 4. 화면/로직

### 업로드 화면 — `src/app/(main)/semester/upload/page.tsx`
- "PDF 업로드" 버튼의 `accept`를 `application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document`로 확장하거나, 버튼 레이블을 "PDF/워드 업로드"로 바꾸고 accept도 같이 확장
- 안내 문구 영역에 "한글(.hwp) 파일은 먼저 PDF로 내보낸 뒤 업로드해주세요" 한 줄 추가

## 5. 수용 기준

- [ ] `.docx` 강의계획서를 업로드하면 텍스트가 추출되어 과목명·시험일·과제·평가비율이 정상적으로 채워진다
- [ ] 텍스트 추출이 거의 안 되는 `.docx`(빈 문서 등)를 넣어도 에러로 죽지 않고 "확인 필요" 상태로 안전하게 떨어진다
- [ ] `.hwp` 파일을 업로드하려고 하면 파일 선택창에서 애초에 걸러지거나, 업로드 화면에 PDF 변환 안내 문구가 보인다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/lib/syllabus/extract.ts` — `isAllowedImageMediaType`, `extractSyllabusCourse`의 분기 구조
- `src/app/api/syllabus/analyze/route.ts` — mediaType 판별해서 `extractSyllabusCourse`에 넘기는 부분
- `src/app/(main)/semester/upload/page.tsx` — `accept` 속성, 안내 문구 위치

## 7. 진행 방식
`mammoth` 설치 → 텍스트 추출 함수 하나 추가 → `extractSyllabusCourse`에 분기 추가 → 업로드 화면 accept/안내 문구 수정, 순서대로 진행하면 됨. `.hwp`는 이번엔 안내 문구로만 처리하고, 파일럿 피드백에서 실제로 `.hwp` 때문에 막히는 사용자가 많으면 그때 별도 스펙(#25 정도)으로 파서 붙이는 방향 검토.
