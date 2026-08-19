# 작업 명세서 #5 — 빠른 입력(음성/사진/직접입력) 실제 AI 연결

> 지금까지(#1~#4)는 "강의계획서 기반 정보"가 흘러가는 파이프라인이었다면, 이번엔 기획안 Layer 2 "할 일 추가"— 학기 중에 생기는 개별 과제/약속을 음성·사진·텍스트로 빠르게 추가하는 기능이에요. `/ai` 화면(`ui_designs/10_voice_input.png`, `11_split.png`)은 이미 만들어져 있지만 전부 타이머로 흉내만 낸 가짜 응답(`quickAddMocks.ts`)이에요.

## 0. 먼저 알아야 할 것 — 데이터 모델 공백

지금 `assignments` 테이블은 **반드시 `course_id`가 있어야** 해요(과목에 속한 과제만 표현 가능). 그런데 기획안의 빠른 입력은 "동아리, 약속, 기타" 같은 **과목과 무관한 일정**도 받을 수 있어야 해요. 그래서 이번 라운드에서 새 테이블을 하나 추가해요.

## 1. 범위

**포함:**
1. `quick_tasks` 테이블 추가 (과목 연결 선택적, 분류 있음)
2. 텍스트/음성 인식 결과를 실제 AI로 분석하는 API (`/api/quickadd/analyze`) — 강의계획서 분석과 같은 패턴으로 Claude API 사용
3. 사진 입력도 같은 API로 이미지 전달해서 분석 (기존 `extract.ts`가 PDF/이미지 둘 다 지원하니 거의 그대로 재사용 가능)
4. 음성 입력은 브라우저 내장 음성 인식(Web Speech API)으로 텍스트 변환 → 같은 텍스트 분석 API로 전달
5. 분석 결과를 확정하면 `quick_tasks`에 저장하고, 명세서 #2의 배치 로직을 재사용해 빈 시간에 실제로 배치

**포함 안 함:**
- 직접입력(수동) 화면은 AI 분석 없이 사용자가 입력한 대로 그대로 저장 (원래 목적이 "AI가 헷갈릴 때 사용자가 직접 넣는 것"이라 AI를 거칠 필요 없음) — 다만 마감일 입력을 지금처럼 자유 텍스트(`"5월 20일 (화)"`)가 아니라 `<input type="date">`로 바꿔서 실제 날짜 데이터로 저장되게는 해주세요
- 사용자의 "선호(한 번에/나눠서)"를 배치 알고리즘이 100% 반영하는 것 — 참고 정보로만 저장, 다음 라운드에서 알고리즘에 반영

## 2. 데이터 모델 변경 — `supabase/migrations/0004_quick_tasks.sql`

```sql
create table public.quick_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid references public.courses (id) on delete set null, -- 과목 무관이면 null
  category text not null check (category in ('course', 'club', 'appointment', 'other')),
  title text not null,
  due_at timestamptz,
  estimated_minutes integer,
  prefers_split boolean not null default false,
  source text not null check (source in ('voice', 'photo', 'manual')),
  raw_input text, -- 음성 transcript나 원본 텍스트 (디버깅/재분석용)
  created_at timestamptz not null default now()
);

create index quick_tasks_user_id_idx on public.quick_tasks (user_id);

alter table public.quick_tasks enable row level security;

create policy "quick_tasks are visible to their owner"
  on public.quick_tasks for select
  using (auth.uid() = user_id);

create policy "quick_tasks are insertable by their owner"
  on public.quick_tasks for insert
  with check (auth.uid() = user_id);
```

## 3. AI 분석 API — `src/app/api/quickadd/analyze/route.ts`

`src/app/api/syllabus/analyze/route.ts`와 거의 같은 구조로 만들면 돼요. 다만 입력이 텍스트일 수도 있다는 게 다름:

```ts
// body: { text: string } 또는 { base64, mediaType } (사진)
```

`src/lib/syllabus/schema.ts` 패턴처럼 `src/lib/quickadd/schema.ts`에 zod 스키마 정의:

```ts
export const QuickTaskSchema = z.object({
  title: z.string(),
  category: z.enum(["course", "club", "appointment", "other"]),
  courseNameGuess: z.string().nullable().describe("과목명으로 추정되면 채움, 아니면 null"),
  dueAt: z.string().nullable().describe("ISO 8601 datetime. 시간 언급 없으면 그날 23:59로"),
  estimatedMinutes: z.number().nullable().describe("작업에 필요한 예상 시간(분). 언급 없으면 null"),
  prefersSplit: z.boolean().describe("사용자가 나눠서 하고 싶다고 했으면 true"),
});
```

`src/lib/quickadd/extract.ts`에 `extractQuickTask({ text })` / `extractQuickTask({ base64, mediaType })` 함수 — 시스템 프롬프트는 "오늘 날짜는 YYYY-MM-DD입니다. '다음 주 월요일' 같은 상대적 표현을 실제 날짜로 변환하세요" 같은 지시 포함 (강의계획서 프롬프트의 날짜 처리 방식 참고).

`courseNameGuess`가 나오면, 서버에서 사용자의 기존 `courses` 목록과 이름을 대조해서 `course_id`를 매칭 시도 (완전 일치 or 부분 포함 정도로 단순하게).

## 4. 프론트엔드 연결

### `VoiceInputPanel.tsx`
`setTimeout` + `VOICE_EXAMPLE` 제거. 브라우저 `SpeechRecognition`(`webkitSpeechRecognition`) 사용:
- 지원 안 하는 브라우저에서는 "이 브라우저에서는 음성 인식이 지원되지 않아요, 텍스트로 입력해주세요" 안내 후 텍스트 입력 폴백 제공
- 인식된 텍스트를 `/api/quickadd/analyze`로 전송 → 결과를 화면에서 쓰는 모양(`ParsedRequest`와 비슷한 구조)으로 변환해서 `onCaptured` 호출

### `PhotoInputPanel.tsx`
`setTimeout` + `PHOTO_EXAMPLE` 제거. 선택한 파일을 base64로 변환해 `/api/quickadd/analyze`에 전송 (기존 `semester/upload`의 파일 처리 코드 참고).

### `ManualInputPanel.tsx`
AI 호출 없이, 입력값을 그대로 `quick_tasks` insert용 데이터로 변환. 마감일 입력을 date input으로 교체.

### `src/app/(main)/ai/page.tsx`
- `handleRegenerate`(가짜 딜레이)를 실제 재분석 호출로 교체하거나, 우선은 "다시 배치"는 명세서 #2의 배치 API를 다시 부르는 것으로 단순화해도 됨
- "이대로 확정" 버튼: `quick_tasks` insert 완료 후, 명세서 #2에서 만든 배치 로직을 이 task 하나에 대해 실행해서 `schedule_blocks`에 study 블록 생성 → 홈으로 이동

## 5. 수용 기준

- [ ] 마이그레이션 적용 후 `quick_tasks` 테이블 생김
- [ ] 텍스트로 "다음 주 화요일까지 자료구조 과제, 2시간 정도"라고 입력하면 실제 날짜/과목/예상시간이 채워짐
- [ ] 사진(과제 안내 캡처 등)을 올리면 같은 방식으로 분석됨
- [ ] 음성 인식이 되는 브라우저에서 말한 내용이 텍스트로 바뀌고 분석까지 이어짐 (안 되는 브라우저에서는 자연스러운 폴백)
- [ ] "이대로 확정"을 누르면 `quick_tasks`에 저장되고, 실제 `schedule_blocks`에 study 블록이 하나 이상 생김
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/app/api/syllabus/analyze/route.ts`, `src/lib/syllabus/extract.ts`, `schema.ts` — AI 분석 API를 통째로 베낄 수 있는 가장 가까운 예시
- `src/app/(main)/semester/upload/page.tsx` — 파일을 base64로 만들어 서버로 보내는 방식
- 명세서 #2의 `placeStudyBlocks` — 새 task 하나를 빈 시간에 배치할 때 재사용

## 7. 진행 방식

- Web Speech API는 브라우저마다 지원이 다르니(특히 iOS Safari), 실제로 브라우저에서 테스트해보고 안 되면 폴백이 자연스러운지 꼭 확인하고 알려주세요.
- AI 프롬프트에 "오늘 날짜"를 반드시 명시해서 넘겨야 상대 날짜 표현이 정확히 계산돼요 — 이 부분 빠뜨리지 않게 주의해주세요.
