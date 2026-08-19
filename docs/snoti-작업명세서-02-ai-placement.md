# 작업 명세서 #2 — AI 자동 배치 로직 (규칙 기반) + schedule_blocks 저장

> 명세서 #1(수업시간표 + schedule_blocks 기초 연결)이 끝난 뒤에 진행하는 문서예요. #1에서 "수업 블록"이 실제로 저장되게 만들었다면, 이번엔 그 수업 사이 "빈 시간"에 과제/시험공부 블록을 자동으로 채워 넣는 Snoti의 핵심 기능을 만들어요.

## 0. 이번 작업의 목표

기획안 6장 "AI 배치 기준"에 나온 규칙을 그대로 코드로 옮기는 게 목표예요:

1. 마감일이 가까운 일정 우선
2. 평가 비율(중요도)이 높은 과목 우선
3. 이미 있는 고정 일정(수업, 개인 일정)과 겹치지 않게 빈 시간에만 배치
4. 긴 공부량은 하루에 몰아넣지 않고 여러 날로 분할
5. 하루 학습량이 과하지 않게 조정

처음부터 완벽한 AI/최적화 알고리즘일 필요는 없어요. **"if문과 정렬로 짜는 규칙 기반 스케줄러"** 정도로 시작하고, 나중에 라운드를 더 돌려서 다듬으면 돼요.

## 1. 범위

**포함:**
- `courses` + `assignments`(과제 마감일, 과목 평가비율)를 입력으로 받아서, 이미 저장된 수업 `schedule_blocks`(tone: 'class')를 피해 빈 시간에 study 블록을 배치하는 함수
- 배치 결과를 실제 `schedule_blocks`에 저장 (`tone: 'study'`, `is_ai_placed: true`)
- 각 블록에 "왜 이 시간에 배치했는지" 이유를 같이 저장 (마감/중요도/빈시간 이유 — 지금 mock 데이터의 `reasons` 필드와 같은 모양)
- 이 로직을 호출하는 API 라우트 하나 (`/api/schedule/generate` 같은 이름)

**포함 안 함:**
- 시험 2주 전 "강화 모드" 세분화, 학습 강도(상/중/하) 선택 — 기획안엔 있지만 다음 라운드
- 실시간 재배치(미완료/새 과제 발생 시 자동 트리거) — 이건 명세서 #4(집중모드) 이후 별도로
- 프론트엔드 화면 연결(그건 명세서 #3에서)

## 2. 데이터 모델 변경 — `supabase/migrations/0003_placement_reasons.sql`

```sql
alter table public.schedule_blocks
  add column assignment_id uuid references public.assignments (id) on delete set null,
  add column placement_reasons jsonb;
```

- `assignment_id`: 이 학습 블록이 어떤 과제/시험 대비인지 (없으면 null — 예: 그냥 "복습" 블록)
- `placement_reasons`: `[{ "tag": "마감", "description": "..." }, ...]` 형태의 배열을 그대로 저장. 배치 당시 계산한 이유를 저장해두면, 나중에 조건이 바뀌어도 "그때 왜 그렇게 배치했는지" 기록이 남아요.

## 3. 배치 로직 — `src/lib/scheduling/placeStudyBlocks.ts` (새 파일)

순수 함수로 만들어서 테스트하기 쉽게 분리해주세요. Supabase 호출은 별도 파일(`src/lib/supabase/scheduleBlocks.ts`, 명세서 #1에서 이미 언급됨)에서 하고, 이 파일은 입력 → 출력이 명확한 로직만 담당:

```ts
type PlacementInput = {
  semester: { startDate: string; endDate: string };
  fixedBlocks: { startsAt: string; endsAt: string }[]; // 이미 확정된 수업/개인 일정 (겹치면 안 되는 시간)
  tasks: {
    id: string; // assignment id
    courseId: string;
    courseName: string;
    title: string;
    dueDate: string; // ISO date
    gradeWeight: number; // 0~100, 해당 과목 평가 비율
    estimatedMinutes: number; // 필요한 총 학습 시간 (없으면 기본값 사용)
  }[];
  dailyMaxMinutes: number; // 하루 최대 학습 배치량 (기본 180분 정도)
};

type PlacedBlock = {
  taskId: string;
  startsAt: string;
  endsAt: string;
  reasons: { tag: "마감" | "중요도" | "빈시간"; description: string }[];
};

export function placeStudyBlocks(input: PlacementInput): PlacedBlock[] { ... }
```

**알고리즘 뼈대 (기획안 9장의 "스케줄링 알고리즘" 순서를 그대로 따름):**

1. `tasks`를 마감일 오름차순 → 같은 마감일이면 `gradeWeight` 내림차순으로 정렬
2. 각 task를 `estimatedMinutes`가 90분을 넘으면 여러 세션(예: 40~60분 단위)으로 분할
3. 오늘부터 마감일 전날까지의 날짜 범위를 훑으면서, `fixedBlocks`와 이미 배치된 블록을 피해 빈 시간을 찾음 (30분 단위 슬롯으로 탐색하면 구현이 단순해져요)
4. 하루에 배치된 총 시간이 `dailyMaxMinutes`를 넘지 않도록 다음 날로 넘김
5. 배치가 끝난 세션마다 `reasons` 생성:
   - "마감": `마감까지 N일 남았고 평가 비율 M%`
   - "빈시간": `수업 사이 빈 시간 활용` / `수업 직후 빈 시간 활용` 등 위치에 따라 다르게
   - 마감일까지 다 못 채웠으면 (빈 시간이 부족하면) 경고성 결과를 같이 반환 (예: `unplaced: PlacedBlock[]`) — 이건 화면에서 "다 배치하지 못했어요"로 보여줄 수 있음

**참고할 기존 코드:** `src/lib/duration.ts`(시간 포맷 함수들), `src/components/features/schedule/mockScheduleBlocks.ts`의 `reasons` 필드 모양(그대로 재사용하면 프론트 작업이 쉬워짐)

## 4. API 라우트 — `src/app/api/schedule/generate/route.ts`

- POST 요청, body 없이 로그인한 사용자 기준으로 동작 (기존 `src/app/api/syllabus/analyze/route.ts` 패턴 참고: `route.ts` 안에서 곧바로 로직 호출)
- 서버 사이드에서 Supabase(`src/lib/supabase/server.ts`)로 사용자의 `courses`, `assignments`, `semesters`, 기존 `schedule_blocks`(class + 이미 배치된 study)를 조회
- `placeStudyBlocks` 호출 → 결과를 `schedule_blocks`에 insert (`tone: 'study'`, `is_ai_placed: true`, `assignment_id`, `placement_reasons`)
- 응답으로 새로 만든 블록 목록을 JSON으로 반환 (화면에서 바로 보여줄 수 있게)

## 5. 수용 기준

- [ ] 마이그레이션 적용 후 `schedule_blocks`에 `assignment_id`, `placement_reasons` 컬럼이 생김
- [ ] 과목 2~3개 + 과제/시험 마감일이 있는 테스트 데이터로 `/api/schedule/generate`를 호출하면, 실제 수업 시간과 겹치지 않는 study 블록들이 `schedule_blocks`에 생성됨
- [ ] 하루에 몰리지 않고 여러 날로 분산돼서 배치됨 (`dailyMaxMinutes` 기준 확인)
- [ ] 각 블록에 마감/중요도/빈시간 이유가 최소 1개 이상 붙어있음
- [ ] 마감일까지 도저히 다 못 넣을 만큼 빡빡한 테스트 케이스에서도 에러 없이, 못 넣은 부분을 알려주는 형태로 응답함
- [ ] `npm run lint`, `npm run build` 통과

## 6. 진행 방식

- AGENTS.md 지침대로, 알고리즘처럼 복잡한 부분은 특히 "지금 이 함수가 뭘 하려는 건지" 예시를 들어 쉽게 설명하면서 진행해주세요.
- 로직 자체가 복잡하니, 만들면서 간단한 테스트 케이스(예: 과제 1개, 마감 3일 남음, 빈 시간 충분한 경우 vs 부족한 경우)를 콘솔 로그나 임시 스크립트로 직접 돌려보고 결과를 보여주면 좋겠어요.
