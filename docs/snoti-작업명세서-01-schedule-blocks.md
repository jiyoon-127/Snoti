# 작업 명세서 #1 — 수업 시간표 캡처 + schedule_blocks 기초 연결

> 이 문서를 클로드코드에게 그대로 붙여넣고 시작하면 돼요. (AGENTS.md 지침대로 각 단계 전에 뭘 왜 하는지 쉬운 말로 먼저 설명해달라고 이미 요청되어 있어요.)

## 0. 왜 이 작업이 먼저인가

Snoti의 핵심은 "AI가 빈 시간에 학습 블록을 자동 배치"하는 것인데, 지금 코드베이스에는 **"빈 시간"을 계산할 방법이 아예 없어요.**

- 강의계획서 분석(`src/lib/syllabus/schema.ts`, `extract.ts`)은 중간/기말고사 날짜, 과제, 성적 비율만 뽑아내고 **수업 요일·시간(시간표)은 전혀 추출하지 않음**
- `schedule_blocks` 테이블은 `supabase/migrations/0001_init.sql`에 만들어져 있지만 **앱 코드 어디에서도 이 테이블에 insert/select 하지 않음**
- 홈 대시보드(`src/app/(main)/home/page.tsx`)의 `TodaySchedule` 컴포넌트, 캘린더(`src/app/(main)/home/calendar/page.tsx`)는 전부 하드코딩/mock

그래서 이번 라운드에서는 **① 수업 시간표를 사용자가 입력/확인할 수 있게 하고 → ② 확정되면 학기 기간 동안 반복되는 수업 일정을 `schedule_blocks`에 실제로 저장하고 → ③ 홈 화면의 "오늘 일정"을 그 실제 데이터로 보여주는 것**까지를 목표로 해요. 이게 되어야 다음 라운드(AI 자동 배치)에서 "이 시간은 비어있다"를 계산할 수 있어요.

## 1. 범위 (Scope)

**포함:**
1. 학기 시작일/종료일을 사용자가 입력 (전역 설정 1개, 학기당 1번)
2. 과목별 수업 요일·시작시간·종료시간 입력 (강의계획서에서 자동 추출은 시도하되, 실패해도 사용자가 검수 화면에서 직접 입력 가능해야 함 — 지금 `weightsNeedsReview`처럼 신뢰도 낮으면 표시하는 패턴과 동일하게)
3. "학기 일정 확정" 시점에 학기 시작일~종료일 사이 매주 반복되는 수업 `schedule_blocks` row를 실제로 INSERT (`tone: 'class'`, `is_ai_placed: false`)
4. 홈 대시보드 `TodaySchedule`을 오늘 날짜의 실제 `schedule_blocks`를 Supabase에서 조회해서 렌더링하도록 교체

**포함 안 함 (다음 라운드로 미룸):**
- AI가 과제/시험공부를 빈 시간에 자동 배치하는 로직 (이건 다음 명세서 #2)
- 캘린더 주/월 뷰 실데이터 연결 (지금은 홈 대시보드 "오늘 일정"만)
- 휴강/과목 드랍 처리
- 공휴일 처리

## 2. 데이터 모델 변경

### 2-1. 새 마이그레이션 파일 `supabase/migrations/0002_class_schedule.sql`

```sql
-- 학기 기간 (사용자당 1개, 지금은 단일 학기만 지원)
create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id)
);

alter table public.semesters enable row level security;

create policy "semesters are visible to their owner"
  on public.semesters for select
  using (auth.uid() = user_id);

create policy "semesters are upsertable by their owner"
  on public.semesters for insert
  with check (auth.uid() = user_id);

create policy "semesters are editable by their owner"
  on public.semesters for update
  using (auth.uid() = user_id);

-- 과목별 수업 시간 (한 과목이 주 2~3회 수업일 수 있으므로 별도 테이블)
create table public.course_meetings (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0=일요일 ... 6=토요일
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now()
);

create index course_meetings_course_id_idx on public.course_meetings (course_id);

alter table public.course_meetings enable row level security;

create policy "course_meetings are visible to the course owner"
  on public.course_meetings for select
  using (
    exists (
      select 1 from public.courses
      where courses.id = course_meetings.course_id
        and courses.user_id = auth.uid()
    )
  );

create policy "course_meetings are insertable by the course owner"
  on public.course_meetings for insert
  with check (
    exists (
      select 1 from public.courses
      where courses.id = course_meetings.course_id
        and courses.user_id = auth.uid()
    )
  );

create policy "course_meetings are deletable by the course owner"
  on public.course_meetings for delete
  using (
    exists (
      select 1 from public.courses
      where courses.id = course_meetings.course_id
        and courses.user_id = auth.uid()
    )
  );
```

> `0001_init.sql` 마이그레이션 하나에 여러 테이블이 들어있던 기존 패턴과 맞춰서, 이번에도 관련 테이블 두 개(semesters, course_meetings)를 한 파일에 넣었어요. 로컬 Supabase에 `npx supabase migration up` (또는 프로젝트에서 쓰던 방식)으로 적용하고, `src/lib/supabase/types.ts`도 새 테이블 타입을 손으로 추가해주세요 (파일 상단 주석에 있는 것처럼 나중에 `supabase gen types`로 통째로 교체 가능).

### 2-2. `src/lib/syllabus/schema.ts` 확장

`SyllabusCourseSchema`에 아래 필드 추가:

```ts
meetings: z
  .array(
    z.object({
      weekday: z.number().min(0).max(6).describe("요일. 0=일 1=월 ... 6=토"),
      startTime: z.string().describe("수업 시작 시각, HH:mm (24시간제)"),
      endTime: z.string().describe("수업 종료 시각, HH:mm (24시간제)"),
    })
  )
  .describe("매주 반복되는 수업 시간. 강의계획서에 명시된 요일/시간만 포함, 불확실하면 빈 배열"),
meetingsConfident: z
  .boolean()
  .describe("수업 시간을 문서에서 명확히 확인했으면 true, 추정했거나 못 찾았으면 false"),
```

`extract.ts`의 `SYSTEM_PROMPT`에도 "수업 요일과 시작/종료 시각을 추출하라"는 지시 한 줄 추가.

### 2-3. `src/components/features/syllabus/course.ts` (Course 타입) 확장

`meetings: { weekday: number; startTime: string; endTime: string }[]`, `meetingsNeedsReview: boolean` 필드 추가. `formatCourse.ts`에서 AI 응답 → Course 변환할 때 이 필드도 매핑.

## 3. UI 변경

### 3-1. 검수 화면 `src/app/(main)/semester/review/page.tsx`

`GradeWeightsField`가 신뢰도 낮을 때 "검토 필요" 배지를 보여주는 것과 같은 패턴으로, 수업 시간 편집 필드를 새로 추가 (예: `ClassMeetingsField.tsx` — 요일 토글 + 시작/종료 시각 입력, 여러 개 추가/삭제 가능. `EditableField.tsx`, `GradeWeightsField.tsx` 컴포넌트 스타일 참고).

### 3-2. 학기 시작/종료일 입력

지금 이걸 입력받는 화면이 아예 없어요. 가장 간단하게: `semester/upload` 페이지 진입 전이나 `semester/review`의 마지막 확정 버튼 근처에, 학기 시작일/종료일을 고르는 간단한 폼(날짜 2개)을 추가하고 `semesters` 테이블에 upsert. (전용 화면을 새로 만들 수도 있지만, 이번 라운드는 최소 구현으로 기존 흐름에 끼워 넣는 걸 권장)

### 3-3. `handleConfirm` (review/page.tsx) 로직 확장

지금은 `saveCourses`만 호출함. 여기에 이어서:
1. `course_meetings` insert (각 course의 meetings)
2. `semesters` upsert (아직 없으면)
3. 학기 시작일~종료일 사이, 각 course_meeting의 요일에 맞춰 매주 반복되는 `schedule_blocks` row들을 생성해서 insert (`title: course.name`, `tone: 'class'`, `starts_at`/`ends_at`은 해당 날짜의 course_meeting 시각, `is_ai_placed: false`, `course_id` 연결)

이 생성 로직은 `src/lib/supabase/scheduleBlocks.ts` 같은 새 파일에 `generateClassBlocks(semester, courses)` 형태의 순수 함수 + `saveScheduleBlocks(supabase, blocks)` 형태로 분리하면 테스트하기 쉬워요 (`src/lib/supabase/courses.ts`의 `saveCourses`/`loadCourseSummaries` 패턴과 동일하게).

### 3-4. 홈 대시보드 `TodaySchedule`

`src/components/features/home/TodaySchedule.tsx`를 열어서 지금 어떻게 되어있는지 확인하고,오늘 날짜(`starts_at`이 오늘인) `schedule_blocks`를 Supabase에서 불러오는 걸로 교체. `home/page.tsx`가 서버/클라이언트 컴포넌트인지에 따라 `semester/page.tsx`처럼 `useEffect` + `createClient()`(클라이언트) 또는 서버 컴포넌트에서 `lib/supabase/server.ts` 사용 — 기존 코드베이스에 이미 두 패턴이 다 있으니 일관성 있게 맞춰서 선택.

## 4. 수용 기준 (완료 체크리스트)

- [ ] `supabase/migrations/0002_class_schedule.sql` 적용 후 `semesters`, `course_meetings` 테이블이 실제로 생김
- [ ] 강의계획서 PDF를 업로드하면 (수업 시간이 명시된 문서 기준) 검수 화면에 수업 요일/시간이 채워져서 보임
- [ ] 검수 화면에서 수업 시간을 수동으로 추가/수정/삭제할 수 있음
- [ ] 학기 시작일/종료일을 입력할 수 있음
- [ ] "확정하기"를 누르면 `courses`, `assignments`뿐 아니라 `course_meetings`, `semesters`, `schedule_blocks`(수업 블록들)까지 실제로 저장됨 (Supabase 대시보드에서 직접 확인)
- [ ] 홈 화면(`/home`)의 오늘 일정 영역에 오늘 요일에 해당하는 실제 수업이 보임 (수업이 없는 요일이면 빈 상태를 자연스럽게 보여줌)
- [ ] 기존 흐름(과목 저장, 학기 개요 화면)이 깨지지 않음 — `npm run lint`, `npm run build` 통과

## 5. 참고할 기존 코드 (패턴 그대로 따라가기)

- `src/lib/supabase/courses.ts` — Supabase insert/select 함수를 어떻게 분리했는지
- `src/app/(main)/semester/review/page.tsx` — 검수 화면에서 confirm 시 저장 흐름, 로딩/에러 상태 처리 패턴
- `src/components/features/syllabus/GradeWeightsField.tsx`, `EditableField.tsx` — "신뢰도 낮으면 강조 표시" UI 패턴
- `src/lib/syllabus/schema.ts`, `extract.ts` — AI 추출 스키마/프롬프트 확장하는 법

## 6. 진행 방식 (AGENTS.md 참고)

- 이 프로젝트 진행자는 코딩 초보자예요. 마이그레이션 실행, 파일 수정 등 하기 전에 "지금 뭘 하려는지, 왜 하는지"를 1~2문장 쉬운 말로 먼저 설명하고 진행해주세요.
- 전문 용어(RLS, upsert, seed 등)는 짧게 풀어서 설명해주세요.
- 다 끝나면 위 "수용 기준" 체크리스트를 하나씩 확인해서 알려주세요.
