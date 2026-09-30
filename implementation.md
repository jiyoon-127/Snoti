# Snoti — Implementation

`README.md`가 무엇을, 왜 만드는지를 설명한다면, 이 문서는 그걸 어떻게 만들었고/만들고 있는지를 설명한다. 데이터 모델, 모듈 구조, 그리고 이 프로젝트의 핵심인 스케줄링 알고리즘을 코드 수준까지 풀어썼다.

---

## 1. 시스템 구성

```
Client (Next.js App Router, PWA)                    ▲ Web Push (VAPID)
   │  fetch                                          │
   ▼                                                  │
API Routes (src/app/api/**)  ──── Google Gemini API (강의계획서/이미지/자연어 분석)
   │                     ▲                            │
   │                     └── 외부 ICS 파일/URL (캘린더 가져오기)
   ▼
Supabase (PostgreSQL + Auth + Row Level Security)
   │
   └── DB 트리거(친구요청/수락/응원) ──▶ notifications 테이블 ──▶ Database Webhook
                                                              ──▶ /api/notifications/webhook ──▶ web-push 발송
```

- 인증: 첫 방문 시 익명 로그인이 자동으로 이루어지고, `/settings`·`/login`에서 이메일/비밀번호로 정식 계정으로 승격할 수 있다. 승격 방식이라 기존 데이터가 그대로 이어진다.
- 모든 테이블에 RLS(Row Level Security)가 적용되어 있어, 클라이언트에서 직접 Supabase를 호출해도 본인 데이터만 조회/수정된다.
- AI 호출이 필요한 경로(`/api/syllabus/analyze`, `/api/quickadd/analyze`)는 개발 중 비용 발생을 막기 위한 목(mock) 모드를 지원한다 (`AI_MOCK_MODE` 플래그, `.env.local`의 `MOCK_AI`로 제어).
- 알림: 친구 요청·수락·응원이 발생하면 Postgres 트리거가 `notifications` 테이블에 행을 남기고, 이 insert를 구독하는 Supabase Database Webhook이 서버 라우트를 호출해 실제 웹 푸시를 보낸다. 클라이언트 코드(`sendFriendRequest`/`sendCheer` 등)는 기존 그대로 DB에 쓰기만 하면 되고, 알림 발송은 DB 레이어에서 자동으로 일어난다 — 푸시 권한이 없는 사용자에게도 `notifications` 행 자체는 남으므로 인앱 알림함은 항상 동작한다.

---

## 2. 데이터 모델

```
profiles ──1:N── courses ──1:N── assignments
   │                │
   │                └──1:N── course_meetings   (주간 수업시간, 빈 시간 계산의 기준)
   │
   ├──1:N── semesters          (현재는 사용자당 1개 학기만 지원)
   ├──1:N── schedule_blocks    (course_id·assignment_id 모두 선택적으로 참조)
   ├──1:N── quick_tasks        (course_id 선택적 — 과목 무관 항목도 저장)
   ├──1:N── streak_activity
   ├──1:N── fatigue_checkins   (하루 1건)
   ├──1:1── user_scheduling_stats
   ├──N:N── friendships / cheers (friend_code 기반)
   ├──1:N── notifications        (친구요청/수락/응원/리마인더 — 트리거로 자동 생성)
   ├──1:N── push_subscriptions   (기기별 웹 푸시 구독)
   ├──1:N── calendar_imports     (가져온 외부 캘린더 소스, schedule_blocks.calendar_import_id로 참조됨)
   └──1:N── feedback             (설정 화면에서 보낸 자유 서술형 피드백 — insert만 가능, 팀만 조회)
```

| 테이블 | 역할 |
|---|---|
| `profiles` | 사용자 프로필. 표시이름·친구코드·선호 학습시간대(`preferred_study_windows`)·하루 최대 학습시간(`preferred_daily_max_minutes`) |
| `courses` | 과목. 교수명, 중간/기말고사 일정, 평가비율(중간/기말/과제/기타 — `grade_weight_other`는 출석·참여 등 과제로 보기 애매한 항목용) |
| `course_meetings` | 과목별 주간 수업시간(요일·시작·종료) — 빈 시간 계산의 기준이 되는 고정 일정 |
| `assignments` | 과제/시험. 과목에 종속, 마감일. 시험이 리포트 등으로 대체되면 `"중간고사 대체 과제"` 같은 이름으로 이 테이블에 들어가고 `courses.midterm_date`는 null이 된다 |
| `semesters` | 학기 시작일/종료일 |
| `schedule_blocks` | 실제 배치된 일정 블록(수업/학습/개인/루틴). 완료 여부·실제 소요시간·체감 난이도(`perceived_difficulty`, 1~3)·`placement_reasons`(배치 이유) 기록 |
| `quick_tasks` | 과목과 무관한 빠른 입력 항목(동아리/약속/기타), 분류·마감·예상시간 저장 |
| `fatigue_checkins` | 하루 1건, 그날의 컨디션(1~5점) |
| `user_scheduling_stats` | 사용자별 소요시간 보정 계수, 완료율 높은 요일/시간대 |
| `streak_activity` | 하루 1건, 그날 학습했는지 기록 |
| `friendships`, `cheers` | 친구 관계, 응원 기록 |
| `notifications` | 인앱 알림함의 원본 데이터. `type`(friend_request/friend_accepted/cheer/daily_reminder), `is_read`, 발생시킨 사용자(`actor_user_id`). 클라이언트가 직접 insert하지 않고 트리거로만 생성됨 |
| `push_subscriptions` | 사용자별 브라우저 푸시 구독 정보(endpoint, 키). 로그아웃/구독 해제 시 삭제 |
| `calendar_imports` | 가져온 외부 캘린더 소스(라벨, URL, 마지막 동기화 시각). `schedule_blocks.calendar_import_id`로 어떤 일정이 어느 소스에서 왔는지 추적 |
| `feedback` | 설정 화면 "피드백 보내기"에서 온 자유 서술형 텍스트 + 어느 화면에서 보냈는지(`page_path`). RLS가 insert만 허용하고 select 정책이 없어 본인도 자기 글을 다시 못 읽음(팀이 DB에서 직접 확인) |

`schedule_blocks`에는 가져온 외부 일정을 표시하기 위한 컬럼 두 개가 추가됐다: `calendar_import_id`(어느 가져오기에서 왔는지)와 `external_uid`(원본 ICS의 UID — 사용자·UID 조합에 유니크 인덱스를 걸어, 같은 캘린더를 다시 동기화해도 중복 생성 없이 upsert된다).

---

## 3. 핵심 모듈

| 경로 | 역할 |
|---|---|
| `src/lib/syllabus/extract.ts`, `schema.ts` | 강의계획서 PDF/.docx → 과목/시험/과제/평가비율/수업시간 구조화 (Google Gemini API). .docx는 `mammoth`로 먼저 텍스트만 추출해 텍스트 파트로 넘긴다(.hwp는 미지원) |
| `src/lib/quickadd/extract.ts`, `schema.ts` | 음성/사진/텍스트 → 과제·일정 구조화 |
| `src/lib/scheduling/placeStudyBlocks.ts` | **스케줄링 엔진 본체** — 아래 4장에서 상세 설명 |
| `src/lib/scheduling/computeUserStats.ts` | 완료 기록 → 개인화 보정 계수 계산 (순수 함수) |
| `src/lib/scheduling/streakMilestones.ts` | 스트릭 3/7/14/30/60/100일 달성 시 축하 메시지 결정 (순수 함수) |
| `src/lib/supabase/courseDifficulty.ts` | 과목별 체감 난이도(`perceived_difficulty`) 평균 계산 → 배치 시 예상 시간 보정 (표본 3건 미만은 미적용) |
| `src/components/features/syllabus/ExamDateField.tsx` | 시험 날짜 입력 — "없음" 선택, "시험 대신 과제로 대체" 체크박스(날짜를 과제 마감일로 바로 전환) |
| `src/components/features/syllabus/AssignmentsField.tsx` | 과제 이름+마감일(선택)을 여러 개 추가/삭제하는 입력 — 강의계획서 검수/직접 입력/과목 상세 3곳에서 공용. `AssignmentInput`이 선택적 `id`를 들고 다녀서, 과목 상세에서 저장할 때 기존 행인지 새 행인지 구분할 수 있다(6.5절) |
| `src/app/(main)/semester/course/[courseId]/page.tsx` | 과목 상세 — 이름·수업시간·시험·평가비율·과제를 확인/수정하고 과목을 삭제할 수 있다 |
| `src/app/(main)/home/calendar/block/[blockId]/page.tsx` | 캘린더 일정 상세 — 시간 변경/나눠서 하기/삭제뿐 아니라, 연결된 과제가 있으면 과제 이름·마감일·마감 시각을 그 자리에서 바로 고치고, 과목도 다시 고를 수 있다(6.6절) |
| `src/components/features/syllabus/EditableField.tsx`, `DateEditableField.tsx` | 연필→체크 인라인 편집 필드 — 편집 중에는 글자를 흐리게, 체크로 저장하면 진하게 바꿔서 "체크를 안 눌러 저장이 안 되는" 실수를 시각적으로 막는다(7.4절) |
| `src/lib/image/resizeImage.ts` | 업로드된 사진을 AI에 보내기 전 브라우저에서 리사이즈(긴 변 1600px, JPEG) — 강의계획서 업로드·퀵애드 사진 인식 양쪽에서 공용(6.8절) |
| `src/lib/scheduling/format.ts` | 날짜/시간 포맷 헬퍼 + `scheduleBlockDisplayTitle`/`withCourseBracket` — 일정 제목에 `[과목명]`을 저장 시점이 아니라 보여줄 때마다 계산해서 붙인다(6.7절) |
| `src/lib/supabase/*.ts` | 테이블별 조회/저장 함수 (courses, scheduleBlocks, quickTasks, checkins, profile, friends, report, rebalance …) |
| `src/app/api/schedule/generate/route.ts` | 스케줄링 엔진 호출 API — 최초 배치 |
| `src/app/api/checkins/route.ts` | 컨디션 체크인 저장 |
| `src/app/api/calendar/export.ics/route.ts` | 표준 캘린더 파일(.ics) 내보내기 |
| `src/app/api/calendar/import/route.ts` | ICS 파일/URL 파싱 → `calendar_imports` upsert → `schedule_blocks`에 개인 일정으로 upsert |
| `src/lib/supabase/notifications.ts` | 인앱 알림함 조회/읽음 처리 (`loadNotifications`, `loadUnreadCount`, `markRead`) |
| `src/app/api/push/subscribe`, `unsubscribe/route.ts` | 웹 푸시 구독 등록/해제 |
| `src/app/api/notifications/webhook/route.ts` | Supabase Database Webhook 수신 → `web-push`로 실제 발송 (사용자가 직접 호출하지 않음) |
| `src/app/api/reminders/daily-focus/route.ts` | 선호 시간대 기준 하루 1회 리마인더 생성 (cron 전용) |
| `public/sw.js` | 웹 푸시 수신 및 알림 표시를 담당하는 서비스워커 |

---

## 4. 스케줄링 알고리즘

Snoti의 핵심 가치는 "사용자는 무엇을 해야 하는지만 알려주고, 언제·얼마나·어떤 순서로는 AI가 정한다"는 것이다. 이 장은 그 계산을 실제로 어떻게 하는지, 그리고 단일 규칙 기반 정렬에서 어떻게 다각화하고 있는지를 설명한다.

### 4.1 기본 구조 (현재 구현)

```ts
type PlacementInput = {
  semester: { startDate: string; endDate: string };
  fixedBlocks: { startsAt: string; endsAt: string }[]; // 수업·개인 일정 — 겹치면 안 되는 시간
  tasks: {
    id: string;
    courseId: string;
    dueDate: string;
    gradeWeight: number;       // 0~100
    estimatedMinutes: number;
  }[];
  dailyMaxMinutes: number;
  preferredWindows?: { weekday: number | null; startTime: string; endTime: string }[];
  recentAvgFatigue?: number;   // 최근 3일 평균 (1~5)
};

function placeStudyBlocks(input: PlacementInput): PlacementResult
```

처리 순서:

1. `tasks`를 마감일 오름차순 → 동일 마감일이면 평가비율 내림차순으로 정렬
2. 90분을 넘는 학습량은 40~60분 단위 세션 여러 개로 분할
3. 오늘(또는 학기 시작일 중 늦은 쪽)부터 마감 전날(또는 학기 종료일 중 이른 쪽)까지, 하루 08:00~23:00을 30분 단위로 훑어 빈 슬롯을 탐색 — `preferredWindows`가 있으면 그 시간대를 먼저 훑고, 부족하면 전체 범위로 확장. 단 마감일이 오늘·내일이라 "전날까지"로는 탐색 범위가 아예 안 남으면 마감일 당일까지는 예외적으로 허용한다(안 그러면 마감 임박 과제가 빈 시간이 있어도 항상 배치 실패로 떨어지는 버그가 있었음)
4. 이미 확정된 일정(수업 등)이나 다른 학습 세션과는 앞뒤로 최소 60분(`BUFFER_MINUTES`)을 띄워서 배치한다 — 세션끼리 거의 붙어서 하루가 빡빡해 보이지 않도록, 세션 사이에 눈에 띄는 빈 시간이 실제로 남는다
5. `recentAvgFatigue`가 높은 날은 그날의 유효 `dailyMaxMinutes`를 낮춰서 계산
6. 과목별 체감 난이도 평균이 2.5 이상이면(`courseDifficulty.ts`, 표본 3건 이상) `estimatedMinutes`에 1.2배 보정을 적용
7. 배치마다 `placement_reasons`에 근거를 태깅: `마감`, `중요도`, `빈시간`, `선호시간`
8. 결과에 `stats`(고려한 과제 수, 검토한 빈 시간 후보 수, 피한 충돌 수)를 함께 반환 — 배치 결과 화면의 "AI 작업 요약"에 그대로 노출된다

이 8단계가 지금 실제로 배포되어 있는 전부다. 알림·리포트·캘린더 연동 같은 주변 기능들이 이번 라운드에서 자리를 잡은 지금, 다음 라운드의 무게중심은 이 엔진 자체를 더 정교하게 만드는 쪽으로 옮겨간다 — Snoti의 핵심 가치가 "언제·얼마나·어떤 순서로"의 계산을 대신해주는 것이라면, 그 계산이 얼마나 정교한지가 곧 제품의 경쟁력이기 때문이다. 아래 4.2~4.8은 지금의 2단 정렬(마감일 → 평가비율)을 총 학습시간 산정·다요인 가중치·다중 모드·간격 복습·탐색 성능까지 확장하는 설계다 — 팀 내부 검토 자료(`Snoti_시험기간_학습일정_배치알고리즘.pdf`)의 설계를 반영했고, 다음 개발 라운드의 최우선 과제로 잡고 있다.

### 4.2 설계 확장 개요 — 4단계 프레임워크와 원칙

다음 단계 설계는 지금의 "즉시 빈 시간 채우기" 방식을 4단계로 분리한다: **입력 정보 → 총 공부시간 설정 → 시간 분배 → 수행 후 재계획.** 각 단계를 독립적으로 검증·교체할 수 있게 나눠서, 예를 들어 "시간 분배" 방식만 바꾸고 싶을 때 "총 공부시간 설정" 로직은 그대로 둘 수 있게 한다.

입력으로 받는 정보와 지금 구현 상태:

| 입력 | 의미 | 현재 구현 상태 |
|---|---|---|
| 시험 일정 | 시험 날짜·주요 시험 목록 | `courses.midterm_date`/`final_date`로 이미 있음 |
| 과목 중요도 | 과목별 우선순위 | `grade_weight_*`(평가 비율)로 대체 사용 중 |
| 일정 강도 | 하루 공부 가능 시간 | `profiles.preferred_daily_max_minutes`로 이미 있음 |
| 캘린더 빈 시간 | 수업·약속 제외 시간 | `schedule_blocks`의 `fixedBlocks`로 이미 있음 |
| 수면 시간 | 평균 수면·취침 시간 | 아직 없음 — 지금은 모든 사용자에게 고정된 08:00~23:00 탐색 범위를 적용 |

설계 원칙 세 가지:

1. **초기 입력은 단순하게** — 최소한의 정보만으로 바로 학습시간을 계산할 수 있어야 한다. 지금 온보딩(선호 시간대·하루 최대 학습량 입력)이 이미 이 원칙을 따른다.
2. **난이도·진도는 직접 묻지 않음** — 사용자의 주관적 예측 대신 실제 수행 데이터로 자동 추정한다. `courseDifficulty.ts`(체감 난이도, 6.3절)와 `computeUserStats`(완료 기록 기반 보정, 4.7절)가 이미 이 원칙으로 만들어져 있다.
3. **실제 수행 데이터를 통해 보정** — 계획 대비 실제 공부시간·피드백을 반영해 가중치를 자동 조정한다. 아래 4.3절의 `A_i`가 이 원칙을 공식화한 것이다.

즉 완전히 새로운 방향이 아니라, 이미 부분적으로 구현된 개인화 원칙("난이도를 직접 안 묻고 추정한다")을 스케줄링 엔진의 우선순위 계산 전체로 일반화하는 작업이다.

### 4.3 총 공부시간 산정과 과목별 가중치 배분

**① 총 학습시간 산정.** 지금은 "얼마나 공부해야 하는지" 총량을 미리 계산하지 않고, 과제를 우선순위대로 하나씩 빈 시간에 채워 넣다가 `dailyMaxMinutes`에 닿으면 멈춘다. 설계는 그 전에 상한선 자체를 먼저 계산하는 단계를 추가한다:

```
총 공부가능시간 = 캘린더 빈 시간 − 휴식/회복 시간
총 학습시간     = 총 공부가능시간 × 일정 강도
```

`일정 강도`는 지금의 `dailyMaxMinutes`를 시간 비율(0~1)로 일반화한 것으로 볼 수 있다 — "하루 최대 몇 분"이 아니라 "빈 시간 중 몇 %를 공부에 쓸지"로 표현이 바뀐다.

**② 과목별 가중치.** 과목 i의 우선순위를 하나의 곱셈 가중치로 표현한다:

```
W_i = I_i × A_i × U_i
```

- `I_i`(초기 중요도) — 과목의 기본 중요도. 지금의 `gradeWeight`(평가 비율)가 이미 이 역할을 한다.
- `A_i`(수행 후 보정) — 이전 수행 결과를 반영한 보정 계수. 4.7절 `computeUserStats`의 `durationCorrectionFactor`, 6.3절 `courseDifficulty`의 체감 난이도 평균이 합쳐져서 이 값이 된다.
- `U_i`(시험 직전 임박도) — 시험까지 남은 기간에 따른 긴급도. 아래 `examBoost(daysLeft)` 함수가 정확히 이 역할이다 — 시험 D-14부터 최대 1.6배까지 가중치를 올리는 감쇠 함수를 `U_i`로 그대로 쓸 수 있다.

```ts
function examBoost(daysLeft: number, boostFactor = 0.6): number {
  if (daysLeft > 14) return 1;
  return 1 + ((14 - daysLeft) / 14) * boostFactor; // 시험이 가까울수록 최대 1.6배까지 가중
}
```

**③ 과목별 학습시간 배분.**

```
T_i = T_min,i + T_remaining × (W_i / ΣW)
```

각 과목에 최소 학습시간(`T_min,i`)을 먼저 보장하고, 남은 시간(`T_remaining` = 총 학습시간 − ΣT_min)을 가중치 비율대로 나눈다. 이렇게 하면 평가 비율이 낮은 과목도 최소한의 학습 시간이 항상 확보되고(지금 구조에는 이 보장이 없다 — 우선순위가 낮으면 빈 시간이 부족할 때 아예 배치가 안 될 수 있다), 남는 시간은 중요도 높은 과목에 더 많이 배분된다.

**④ 재조정 규칙.** 한 과목에 더 시간이 필요하다고 판단되면(진행 상황·정답률·다가오는 시험 등을 종합 분석):

1. 아직 배정되지 않은 남은 빈 시간을 먼저 쓴다
2. 그래도 부족하면 우선순위가 낮은 과목의 시간 일부를 줄여 재분배한다(단, `T_min,i` 아래로는 절대 줄이지 않는다)
3. 조정 폭이 크거나 중요한 변화면 사용자에게 확인을 요청한 뒤 최종 반영한다

시험이 끝난 과목은 이 조정 대상에서 제외한다.

이 절 전체는 아직 설계 단계고, 지금 배포된 코드는 여전히 4.1절의 2단 정렬을 쓴다. `I_i`·`A_i`·`U_i`에 해당하는 데이터(`gradeWeight`, `computeUserStats`, `courseDifficulty`, `examBoost`)는 이미 부분적으로 존재하거나 계산되고 있어서, 실제 구현은 "새 데이터를 모으는 일"보다 "이미 있는 값들을 하나의 스코어 함수로 합치는 배선 작업"에 더 가깝다.

### 4.4 모드 다각화

가중치(`I_i`·`A_i`·`U_i`)의 반영 비율을 프로파일로 분리하면, 하나의 스코어 함수로 여러 배치 전략을 표현할 수 있다.

| 모드 | 가중치 특징 | 용도 |
|---|---|---|
| 마감 중심(기본) | `U_i` 비중 높음, 균등 분산 | 평상시 기본값 |
| 학습강도 "상" | `U_i` 비중을 더 높이고 총 학습시간(일정 강도) 상향 | 시험이 임박했거나 몰아서 끝내고 싶을 때 |
| 학습강도 "하" | `U_i` 비중을 낮추고 세션을 더 잘게 분할 | 부담을 줄이고 싶을 때 |

### 4.5 시간 분배 — 연구 기반 원칙

과목별 총 학습시간(`T_i`)이 정해진 다음 실제 캘린더에 앉히는 단계는, 지금 4.1절에 이미 구현된 로직과 거의 같다: 여러 날짜로 분산하고, 90분을 넘으면 40~60분(목표 50분) 세션으로 쪼개고, 캘린더 빈 시간에 배치한다. 이 분산·분할 방식의 근거는 세 가지 연구 기반 원칙이다 — **분산 학습**(한 번에 몰아 공부하지 않기), **휴식 시간 확보**(연속 학습 사이 회복, 지금의 `BUFFER_MINUTES`), **수면 보호**(수면 시간을 침범하지 않는 hard constraint).

앞의 둘은 이미 구현돼 있지만, 수면 보호는 아직 "모든 사용자에게 고정된 08:00~23:00 범위"로만 근사돼 있다 — 사용자가 실제로 입력한 수면·취침 시간을 반영해 탐색 범위 자체를 사용자별로 좁히는 것이 다음 단계다(4.2절 표의 "수면 시간" 입력과 연결).

### 4.6 간격 복습(spaced repetition) — 새로운 배치 대상

기존 배치는 "아직 안 한 일"만 채운다. 여기에 학습 효과 연구에서 근거가 잘 알려진 간격 반복 원리를 적용해, **이미 완료한 학습 블록에 대한 짧은 복습 세션**도 배치 대상에 포함한다.

```ts
const REVIEW_INTERVALS_DAYS = [1, 3, 7, 14];

function scheduleReviews(completedBlock: ScheduleBlock): ReviewTask[] {
  return REVIEW_INTERVALS_DAYS
    .map((d) => addDays(completedBlock.completedAt, d))
    .filter((date) => date <= completedBlock.relatedExamDate)
    .map((date) => ({
      title: `${completedBlock.title} 복습`,
      targetDate: date,
      estimatedMinutes: 20,
      sourceBlockId: completedBlock.id,
    }));
}
```

복습 세션은 같은 슬롯 탐색 로직을 재사용해 배치하되, 예상 시간이 짧아(20분) 기존 학습 블록 사이 자투리 시간에도 들어갈 수 있다. 이는 "시험 직전에 몰아서 공부"가 아니라 "꾸준히 나눠서 기억을 유지"하는 방식으로, 원래 기획안의 문제 정의 중 "막막한 스터디 플랜"이 단순히 시간 배치가 아니라 학습 효과의 문제이기도 하다는 점에 대응한다.

### 4.7 실행 데이터 기반 개인화 (피드백 루프)

4.3절의 `A_i`(수행 후 보정)를 구체적으로 계산하는 절. 완료 기록이 쌓이면 배치가 조정된다:

```ts
type UserSchedulingStats = {
  durationCorrectionFactor: number;   // 실제소요시간 / 예상시간의 평균
  bestCompletionWeekday: number | null;
  bestCompletionHour: number | null;
  sampleSize: number;
};

function computeUserStats(samples: CompletedBlockSample[]): UserSchedulingStats
```

- `computeUserStats`는 순수 함수로 이미 구현되어 있고, 완료 처리(`focus/complete`) 직후 이벤트 기반으로 `user_scheduling_stats`를 갱신한다 — 별도 배치job 없이 데이터가 실시간으로 반영되고, 리포트 화면에도 이 값이 노출된다
- 완료 기록이 5건 미만이면 기본값(보정 없음)을 돌려주는 안전장치가 이미 들어있다
- 다만 이 보정 계수를 `placeStudyBlocks`의 `estimatedMinutes` 계산에 실제로 곱해 넣는 배선은 아직 남아있다 — 계산과 저장까지는 끝났고, 배치 로직이 그 값을 읽어서 쓰는 마지막 연결이 다음 과제다. 표본이 5건 이상 쌓인 사용자가 파일럿에서 나오는 시점에 맞춰 연결할 계획이다

### 4.8 빈 시간 탐색 구조 개선

현재는 학기 전체를 30분 단위로 선형 스캔한다(O(일수 × 하루 슬롯 수)). 학기 중 배치·재배치가 잦아질수록(매주 수십 건) 이 비용이 누적된다. 개선 방향은 사용자별 "가용 슬롯 목록"을 시작 시각 기준으로 정렬된 배열로 유지하고, 새 배치·완료·재구성이 있을 때마다 그 구간만 갱신 + 이분 탐색으로 첫 빈 구간을 찾는 방식이다. 슬롯을 검사할 때마다 전체 범위를 다시 훑지 않아도 되므로, 배치 요청이 잦아지는 학기 중반 이후에 체감 속도 차이가 커진다.

### 4.9 배치와 재구성의 통합

최초 배치(`/api/schedule/generate`)와 미완료 재구성(`previewRebalance`/`confirmRebalance`)은 트리거는 다르지만 "현재 상태를 입력받아 최선의 배치를 반환한다"는 계산 자체는 동일하다. 두 진입점이 4.3절의 스코어링 함수와 4.8절의 슬롯 탐색 모듈을 공유하도록 유지해, 모드 추가나 가중치 조정이 배치·재배치 양쪽에 한 번에 반영되게 한다. 새 과제 추가, 개인 일정 변경, 미완료, 컨디션 저하 — 트리거 종류와 무관하게 같은 엔진이 재계산한다.

---

## 5. 알림 · 캘린더 가져오기

3차 개발 라운드에서 추가된 두 모듈. 둘 다 "만들어두는 것"과 "실제로 쓰게 만드는 것"이 다른 문제라는 관찰에서 출발했다 — 응원·캘린더 내보내기 기능 자체는 이미 있었지만, 응원을 받은 사람이 그걸 확인할 방법이 없었고 캘린더는 내보내기만 되고 가져오기는 없었다.

### 5.1 알림 — DB 트리거 기반, 인앱 알림함이 항상 우선

친구 요청/수락/응원이 일어나는 지점(`sendFriendRequest`, `acceptFriendRequest`, `sendCheer`)은 코드를 건드리지 않았다. 대신 `friendships`/`cheers` 테이블에 Postgres 트리거(`security definer`)를 걸어, insert/update가 일어나면 자동으로 `notifications` 행이 생기게 했다. 이렇게 하면 나중에 알림을 발생시키는 경로가 늘어나도(예: 다른 화면에서 응원을 보내는 기능이 추가되어도) 트리거가 알아서 처리한다.

`notifications` insert는 Supabase Database Webhook으로 `/api/notifications/webhook`을 호출하고, 이 라우트가 수신자의 `push_subscriptions`를 조회해 `web-push`로 실제 브라우저 푸시를 보낸다. 푸시 발송이 실패하거나(구독 만료 등) 사용자가 알림 권한을 아예 안 줬어도 `notifications` 행 자체는 이미 존재하므로, `친구` 탭의 안 읽은 배지와 `/notifications` 화면은 항상 정상 동작한다 — 푸시는 "있으면 좋은" 추가 경로이고, 인앱 알림함이 기본 경로다.

하루 1회 리마인더(`daily_reminder`)는 트리거가 아니라 cron(`/api/reminders/daily-focus`)이 각 사용자의 `preferred_study_windows`를 보고 오늘 시작 시각이 지났는데 완료된 학습 블록이 없으면 생성한다.

### 5.2 캘린더 가져오기 — 옵트인, 수동 동기화

내보내기(`/api/calendar/export.ics`)와 동일한 원칙을 따른다: 자동/백그라운드 동기화는 하지 않고, 설정 화면에서 사용자가 "지금 동기화"를 눌렀을 때만 그 시점 기준으로 가져온다. ICS 파싱은 직접 구현하지 않고 `node-ical`을 사용했다 — 반복 이벤트(RRULE) 처리까지 직접 짜는 건 이번 라운드 범위를 넘어선다고 판단했다.

가져온 이벤트는 `schedule_blocks`에 `tone='personal'`, `is_ai_placed=false`로 저장되고, 원본 ICS의 UID를 `external_uid`에 함께 저장한다. `(user_id, external_uid)`에 유니크 인덱스를 걸어두어서, 같은 캘린더를 다시 동기화해도 새 행이 늘어나는 대신 upsert된다. 별도의 "가져온 일정" 화면을 만들지 않고 기존 `personal` 톤 스타일을 그대로 재사용했는데, 이렇게 하면 `placeStudyBlocks`가 빈 시간을 찾을 때 이미 이 일정들을 `fixedBlocks`로 인식해서 자동으로 피해간다 — 스케줄링 엔진 쪽 코드는 한 줄도 바꿀 필요가 없었다.

### 5.3 KLMS 등 학교 LMS 연동 — 새 코드 없이 기존 가져오기로 해결

KAIST의 KLMS는 Moodle 기반이라 표준 `/calendar/export.php`에서 "달력 URL 가져옴" 버튼으로 개인용 ICS 구독 URL을 발급한다. 이 URL을 5.2절의 "공개 URL로 캘린더 가져오기"에 그대로 붙여넣으면 되므로, LMS 연동을 위한 별도 코드는 만들지 않았다. 대신 이 URL에는 개인 인증 토큰이 포함돼 있어 외부에 공유하면 안 된다는 점이 사용자에게 잘 안 보이는 문제가 있어, `CalendarImportField`에 물음표 도움말 버튼을 추가해 KLMS/Google 캘린더/기타 캘린더별로 URL을 찾는 방법을 안내한다.

---

## 6. 과목 관리 확장

강의계획서 업로드로 과목을 처음 만드는 것과, 그 이후에 정보가 바뀌는 것은 다른 문제다. 시험 범위가 리포트로 바뀌거나, 수업 시간을 나중에야 알게 되거나, 과목을 잘못 만들었을 수 있다. 이번 라운드는 "한 번 만들고 끝"이 아니라 학기 중 계속 고칠 수 있게 만드는 데 집중했다.

### 6.1 과목 상세 화면 — 조회/수정/삭제

`/semester` 과목 카드를 누르면 `/semester/course/[courseId]`로 들어간다. 과목명·수업시간·중간/기말고사·평가비율·과제를 각각 그 자리에서 고칠 수 있고(필드 하나 저장할 때마다 바로 DB에 반영), 하단의 "과목 삭제"는 실수 방지를 위해 한 번 더 확인을 거친다. 삭제하면 `assignments`/`course_meetings`는 FK cascade로 같이 지워지고, `deleteCourse`가 그 과목의 `schedule_blocks`(수업·공부 일정)도 먼저 명시적으로 지운 다음 과목을 지운다 — 처음엔 `schedule_blocks.course_id`가 `on delete set null`이라 일정 자체는 캘린더에 그대로 남기고 연결만 끊었는데, 과목이 없어졌는데 그 과목 이름이 붙은 일정만 캘린더에 계속 남아있으면 혼란스럽다는 피드백을 받고 일정까지 같이 지우도록 바꿨다.

`course_meetings`에는 여전히 update 정책이 없어(insert/delete만) 수정을 "전체 삭제 후 다시 삽입" 방식으로 처리한다(`replaceCourseMeetings`). `assignments`는 이후 update 정책이 추가돼(`0015_assignment_update_policy.sql`), `replaceCourseAssignments`도 전체 삭제 대신 기존 행은 id로 찾아 update, 새로 추가된 행만 insert, 화면에서 지운 행만 delete하는 방식으로 다시 짰다 — 이유는 6.5절 참고.

**버그였던 것 — 수업 시간을 나중에 추가해도 캘린더에 안 뜨는 문제**: `generateClassBlocks`(실제 `schedule_blocks` 생성)는 `saveCourses`(최초 저장) 시점에만 호출됐다. 과목 상세에서 수업 시간을 나중에 추가/수정하면 `course_meetings`만 바뀌고 실제 캘린더 일정은 그대로였다. `regenerateClassBlocksForCourse`(그 과목의 기존 `class` 톤 블록을 지우고 지금 수업 시간 기준으로 학기 전체를 다시 생성)를 만들어 `ClassMeetingsField`의 onChange에 연결해 해결했다.

### 6.2 과제 CRUD와 시험 → 대체 과제 전환

`AssignmentsField`(과제 이름 + 마감일 선택 입력, 여러 개 추가/삭제)를 강의계획서 검수/직접 입력/과목 상세 3화면에 공용으로 쓴다. 직접 입력 화면은 원래 "과제" 칸이 자유 텍스트 한 줄이라 저장 자체가 안 됐던 문제가 있었다(`assignmentsSummary`는 UI 표시용일 뿐 `saveCourses`가 실제로 저장하는 건 `rawAssignments`였음) — 이 필드를 `AssignmentsField`로 교체해서 해결했다.

시험이 실제로는 리포트 등 과제로 대체되는 경우가 있어, `ExamDateField`에 "시험 대신 과제로 대체" 체크박스를 넣었다. 체크하면 그 시점까지 입력해둔 날짜가 `"중간고사 대체 과제"`(또는 `"기말고사 대체 과제"`)라는 이름의 과제로 바로 옮겨지고, `courses.midterm_date`는 null이 된다. 별도 DB 컬럼 없이, 과제 목록에 그 이름의 항목이 있는지로 "지금 대체 모드인지"를 그때그때 유도해서 판단한다.

### 6.3 체감 난이도 기반 배치 보정

같은 과목이라도 교수님에 따라 체감 난이도가 다르다는 피드백에 대응한 v0. 외부 강의평가 크롤링은 이용약관·데이터 신뢰도 문제로 배제하고, `/focus/complete`에 이미 있던(그러나 저장은 안 되던) "오늘 집중 난이도" 선택을 실제로 `schedule_blocks.perceived_difficulty`(1~3)에 저장하도록 연결했다. `loadCourseDifficulty`가 과목별 평균을 계산하고(표본 3건 미만은 제외), 평균이 2.5 이상이면 `/api/schedule/generate`에서 그 과목 과제의 `estimatedMinutes`에 1.2배를 곱한다.

### 6.4 자동 배치 버그 — 마감일이 "오늘"이면 항상 실패하던 문제

`placeStudyBlocks`의 탐색 범위가 "오늘부터 마감 전날까지"였는데, 마감일이 오늘·내일이면 "마감 전날"이 탐색 시작일보다 앞서게 돼서 범위가 통째로 비어버렸다. 빈 시간이 실제로 있어도 항상 배치 실패로 떨어지는 버그였고, 정상 범위가 비었을 때만 마감일 당일까지는 예외적으로 허용하도록 고쳤다(4.1절 3단계).

### 6.5 데이터 정합성 — 저장 요청 경쟁 상태와 "지우고 다시 넣기"가 만든 중복 배치

사용자 리포트("같은 일정이 캘린더에 두 번 뜬다")를 추적해 실제로 서로 다른 두 가지 버그를 찾아 고쳤다.

**① 저장 요청 경쟁 상태(race condition).** 과목 상세 화면의 수업 시간·과제 목록은 alwaysEditing이라 입력할 때마다 바로 저장을 호출한다. 과제 이름을 입력하고 바로 이어서 날짜를 입력하는 것처럼 저장 요청이 짧은 간격으로 연달아 나가면, "통째로 지우고 다시 넣는" 두 요청이 서로 순서를 앞지르면서(늦게 시작한 요청의 delete가 먼저 끝난 insert 뒤에 끼어드는 식으로) 같은 항목이 두 번 남는 경우가 있었다. `handleMeetingsChange`/`handleAssignmentsChange`에 `useRef(Promise.resolve())` 큐를 하나씩 두고, 새 저장 요청을 큐에 체이닝해서 이전 저장이 끝난 뒤에만 다음 저장이 시작되도록 막았다.

**② "지우고 다시 넣기"가 배치 중복 탐지를 무력화한 문제.** 더 근본적인 원인은 `replaceCourseAssignments`가 (6.1절에서 바뀌기 전까지는) 과제 목록을 저장할 때마다 기존 행을 전부 지우고 새 id로 다시 만들었다는 것이다. `schedule_blocks.assignment_id`는 `on delete set null` FK라, 과제 행이 지워지면 이미 배치된 캘린더 일정은 안 지워지고 `assignment_id`만 null로 빠진다. 그 상태에서 `/api/schedule/generate`가 다시 돌면, "이미 배치된 과제인지" 판단 기준(`schedule_blocks` 중 `assignment_id`가 살아있는 것들의 집합)에 이 일정이 더 이상 걸리지 않아서, 같은 과제를 또 새로 배치해버린다 — 결과적으로 제목·마감일이 똑같은 캘린더 일정이 두 개(하나는 연결이 끊긴 옛 블록, 하나는 새로 배치된 블록) 남는다.

과목 상세에서 과제 하나만 추가/수정해도 그 과목의 다른 과제까지 전부 재배치되는 게 이 버그의 전형적인 발동 조건이었다. 근본 수정은 6.1절에서 설명한 `replaceCourseAssignments`의 id 기반 diff 방식 재작성이다 — 기존 과제의 id가 더 이상 안 바뀌니 `assignment_id` 연결이 끊기지 않고, 자동 배치의 중복 탐지도 정상 동작한다.

### 6.6 캘린더 일정 상세에서 과제 직접 관리 — 연결·재연결·과목 재선택

`/home/calendar/block/[blockId]`(일정 상세)에서 study 톤 일정에 연결된 과제가 있으면, 과제 이름·마감일·마감 시각을 그 화면에서 바로 고칠 수 있다(`EditableField`/`DateEditableField` + `handleAssignmentChange` → `updateAssignmentById`). 연결된 과제가 아직 없는 일정(과목을 안 고르고 만들어진 옛날 quickadd 항목 등)은 "이 일정엔 아직 연결된 과제가 없어요" 안내와 함께 과목을 골라 그 자리에서 과제로 등록할 수 있고(`createAssignmentForScheduleBlock`), 이미 연결돼 있어도 잘못된 과목을 골랐으면 드롭다운으로 다시 고를 수 있다(`moveAssignmentToCourse` — `assignments.course_id`와 `schedule_blocks.course_id`를 함께 옮긴다).

### 6.7 일정 제목의 `[과목명]` — 저장이 아니라 그때그때 계산

캘린더에서 어떤 과목의 공부 시간인지 한눈에 보이도록 일정 제목 앞에 `[과목명]`을 붙이는 기능을 처음 만들 때는, 배치/생성 시점에 `schedule_blocks.title`에 `"[과목명] 과제명"` 문자열을 미리 구워서 저장했다. 그런데 이 방식은 과목명을 바꾸거나(6.1절 이름 수정) 과제를 다른 과목으로 옮기면(6.6절) 저장돼있던 문자열은 그대로 남는다는 문제가 있었다 — 그 경로마다 관련 `schedule_blocks` 행을 찾아 title을 다시 써주는 코드를 따로 만들어야 했고, 빠뜨리는 경로가 생길 때마다 옛날 과목명이 캘린더에 남는 버그가 재발했다.

그래서 저장 방식 자체를 바꿨다: `schedule_blocks.title`에는 순수 제목만 저장하고(과제명 그대로, 브라켓 없음), `[과목명]`은 캘린더 어디서 보여주든 그 순간 `courses.name`을 조인해온 `courseName`으로 즉석에서 만든다 — `src/lib/scheduling/format.ts`의 `scheduleBlockDisplayTitle(block)`이 이 계산을 한다(study 톤이면 `[과목명] 제목`, class 톤이면 제목 대신 `courseName`을 그대로 쓰고, 그 외 톤은 제목을 그대로 쓴다). 이렇게 하면 과목명을 바꾸거나 과제를 다른 과목으로 옮겨도, 관련 일정을 찾아 title을 고쳐주는 코드가 아예 필요 없다 — 다음에 그 화면을 볼 때 courses 테이블의 최신 값으로 항상 맞게 보인다.

기존에 이미 브라켓이 구워져 저장된 행들은 이 계산이 한 번 더 브라켓을 덧씌워서 `"[과목명] [과목명] 제목"`처럼 겹쳐 보이는 문제가 있었다 — 마이그레이션(`0016_cleanup_baked_in_course_brackets.sql`)으로 study 톤 일정의 제목 앞에 남아있던 선행 브라켓을 한 번에 벗겨내서 해결했다.

### 6.8 강의계획서/사진 업로드 UX — 드래그·붙여넣기·이미지 압축·다중 사진 병합

강의계획서 업로드(`/semester/upload`)와 퀵애드 사진 인식(`PhotoInputPanel`) 둘 다 파일 선택 버튼 클릭 외에, 드래그해서 놓기와 클립보드 붙여넣기(Ctrl+V — 화면 캡처를 바로 붙여넣는 용도)를 지원한다.

사진은 업로드 전에 브라우저에서 긴 변 1600px로 리사이즈해서 JPEG로 압축한다(`src/lib/image/resizeImage.ts`) — Gemini는 이미지를 해상도 기준으로 토큰을 매기기 때문에, 휴대폰 카메라로 찍은 원본(보통 3000px 이상)을 그대로 보내면 분석 비용이 불필요하게 커진다. 실측 기준 전송 용량이 원본 대비 약 1/3 수준으로 줄었다.

퀵애드 사진 인식은 원래 사진 한 장을 고르면 바로 분석까지 자동으로 넘어가는 구조였는데, 사진을 여러 장(예: 칠판 앞/뒤, 공지 여러 페이지) 넣고 싶어도 방법이 없었고, 클릭 한 번이 바로 분석 시작이라 잘못 눌렀을 때 되돌리기도 애매했다. 사진을 최대 5장까지 목록에 쌓아두고 "분석하기" 버튼을 눌러야 실제 분석이 시작되도록 바꿨고(`PhotoInputPanel`), 여러 장을 한 번에 보내면 서버가 "같은 할 일에 대한 사진 여러 장"으로 안내해 한 번의 Gemini 요청으로 합쳐서 인식한다(`extractQuickTask`의 `images` 배열, `/api/quickadd/analyze`).

강의계획서 업로드는 반대로 "여러 과목을 한 번에 업로드"(파일/사진 그룹마다 별도 과목으로 분석)를 시도했다가, 한 번의 업로드 세션에서 과목이 여러 개로 나뉘는 게 오히려 헷갈린다는 피드백을 받고 되돌렸다 — 지금은 한 세션에서 올리는 자료는(몇 개를 몇 번에 나눠 넣든) 전부 한 과목으로 합쳐서 분석한다. 다른 과목은 이 화면을 다시 열어서(학기 화면의 "+ 과목 추가") 따로 올려야 한다. 서버(`/api/syllabus/analyze`)는 여전히 그룹 단위로 나눠 처리하는 구조(`groupSizes`)를 그대로 두고 있어서, 나중에 다시 여러 과목 업로드가 필요해지면 클라이언트만 바꾸면 된다.

## 7. UI/UX 정비

### 7.1 디자인 토큰 정리

팀이 만든 `ui_designs/UI DESIGN.md`(색상·spacing·radius·타이포그래피 토큰 정의)를 기준으로 핵심 토큰 3가지를 앱 전체에 적용했다: 주요 색상을 Tailwind 기본 `sky-500`(`#0ea5e9`)에서 디자인 시스템이 정의한 `#4EA7E8`로, 카드 모서리를 `rounded-2xl`(16px)에서 `rounded-xl`(12px)로, 화면 좌우 여백을 24px에서 16px로 통일했다. Tailwind v4가 색상표 전체를 CSS 변수로 노출하는 걸 이용해 `globals.css`에서 `--color-sky-500`만 재정의하는 식으로 처리해서, 버튼·아이콘·뱃지 등 개별 컴포넌트를 일일이 고칠 필요가 없었다. 다크모드는 같은 변수를 `color-mix()`로 어둡게 파생한다(사용자 피드백 — 다크모드 색이 라이트모드 값 그대로라 너무 쨍했음).

### 7.2 로딩 상태 통일

화면마다 제각각이던 "불러오는 중..." 텍스트를 로고 색과 통일된 스피너(`Spinner` 컴포넌트 — 가운데 달력 아이콘 + 도는 하늘색 고리)로 바꿨다. 데이터가 부분적으로 준비될 때마다 화면 일부가 하나씩 나타나던 것도(예: 헤더는 뜨는데 목록은 "불러오는 중") 페이지 전체를 게이팅해서 한 번에 완성된 화면만 보여주도록 정리했고, 탭 전환 시 새 화면이 뜨기 전 빈 화면이 잠깐 보이던 것도 `(main)/loading.tsx`(Next.js 라우트 세그먼트 로딩 UI)로 메웠다.

### 7.3 PWA 앱 바로가기 (홈 화면 위젯 대체)

"홈 화면 위젯" 요청에 대한 v0. 웹앱은 OS 수준 권한이 없어 다른 앱처럼 실시간 갱신되는 진짜 위젯을 만들 수 없다(네이티브 앱 전환이 필요한 영역이라 이번 범위 밖). 대신 `manifest.ts`에 `shortcuts`(오늘 일정/빠른 입력/집중 시작)를 추가해, 홈 화면에 설치한 아이콘을 길게 눌렀을 때 뜨는 바로가기 메뉴로 가장 비슷하게 흉내냈다(Android/데스크톱 크롬만 지원, iOS Safari는 미지원).

### 7.4 연필→체크 편집 — "체크를 안 눌러서 저장이 안 됨"을 시각적으로 막기

과목명·과제 마감일처럼 연필→체크 두 단계로 편집하는 필드(`EditableField`, `DateEditableField`)는, 체크 버튼이 눈에 잘 안 띄어서 값을 고쳐놓고도 체크를 안 눌러 저장이 안 되는 경우가 있었다(사용자 피드백). 편집 중인 입력창 글자색을 저장 전에는 흐리게, 체크를 눌러 저장되면 진하게 바꿔서 "흐리다 = 아직 저장 안 됐다"가 바로 보이게 했다. 6.6절의 과제 이름/마감일 편집도 원래는 체크 없이 바로 저장되는 alwaysEditing 방식이었는데, "수정 버튼이 안 보인다"는 피드백을 받고 이 필드들도 연필→체크 방식으로 되돌려서 같은 흐림 효과를 적용받게 했다 — 목록형 필드(수업 시간·평가 비율·과제, 6.1절)처럼 "새 항목이 통째로 날아가는" 위험이 없는 단일 필드는 이 방식이 더 안전하다.

---

## 8. API 엔드포인트

| 엔드포인트 | 메서드 | 역할 |
|---|---|---|
| `/api/syllabus/analyze` | POST | 강의계획서 PDF/사진 분석. `groupSizes`로 업로드된 파일들을 과목 단위 그룹으로 나눠 그룹마다 하나의 결과로 합쳐 추출한다(6.8절) |
| `/api/quickadd/analyze` | POST | 빠른 입력(텍스트/사진) 분석. 사진은 `images` 배열로 여러 장을 한 번에 받아 "같은 할 일의 여러 장"으로 합쳐 인식한다(6.8절) |
| `/api/schedule/generate` | POST | 스케줄링 엔진 호출 — 최초 배치 |
| `/api/checkins` | POST | 오늘의 컨디션 체크인 저장 |
| `/api/calendar/export.ics` | GET | 현재 일정을 표준 캘린더 파일로 내보내기 (사용자가 버튼을 눌렀을 때만 호출되는 옵트인 방식) |
| `/api/calendar/import` | POST | ICS 파일/URL을 개인 일정으로 가져오기 (마찬가지로 옵트인, 수동 동기화) |
| `/api/push/subscribe`, `/api/push/unsubscribe` | POST | 웹 푸시 구독 등록/해제 |
| `/api/notifications/webhook` | POST | Supabase Database Webhook 전용 — 사용자가 직접 호출하지 않음, 실제 푸시 발송 트리거 |
| `/api/reminders/daily-focus` | POST | 하루 1회 리마인더 생성 (cron 전용) |

---

## 9. 구현 현황

| 영역 | 상태 | 비고 |
|---|---|---|
| 회원가입/로그인, 학기 설정, 강의계획서 업로드·추출 | 완료 | 익명 계정 → 이메일 계정 승격 방식 |
| 빠른 입력(음성/사진/텍스트), AI 일정 배치, 배치 확인 | 완료 | 마감일·평가비율·빈 시간 기준 규칙 기반 배치 |
| 홈 대시보드, 집중 모드, 완료 피드백, 미완료 재구성, 스트릭 | 완료 | |
| 친구 기능(요청/수락, 스트릭·집중 상태 조회, 응원) | 완료 | |
| 선호 학습시간대·컨디션 체크인 반영 (4.1절) | 완료 | `placeStudyBlocks`가 실제로 소비 |
| AI 작업 요약(배치 근거 수치화), 문구 개편 | 완료 | |
| 완료 기록 기반 개인화 보정 (4.7절) | 계산은 완료, 배치 반영은 다음 단계 | `computeUserStats`는 구현·실시간 갱신됨. 배치 로직에서 보정 계수를 읽어 쓰는 배선만 남음 |
| 캘린더 내보내기(.ics) | 완료 | |
| 리포트 탭 상시화 (하단 네비게이션 개편 + FAB 공통화) | 완료 | |
| 알림 인프라 (인앱 알림함 + 웹 푸시), 친구요청·응원·리마인더 알림 (5.1절) | 완료 | 실제 발송은 배포 후(Database Webhook은 공개 도메인 필요) 재확인 예정 |
| 캘린더 가져오기(import) (5.2절), KLMS 등 LMS 연동 안내 (5.3절) | 완료 | LMS 연동은 기존 가져오기 재사용, 신규 코드 없음 |
| 과목 상세(조회/수정/삭제), 과제 CRUD, 시험→대체 과제 전환 (6.1~6.2절) | 완료 | |
| 체감 난이도 기반 배치 보정 (6.3절) | 완료 | 표본 3건 미만인 과목은 보정 없음 |
| 수업/세션 간 버퍼(60분), 하루 학습량 안전 상한(3시간, 완료율 좋으면 해제), 스트릭 마일스톤 축하, 자동 배치 "당일 마감" 버그 수정, .docx 강의계획서 지원 | 완료 | |
| 데이터 정합성 버그 수정 — 저장 경쟁 상태, "지우고 다시 넣기"로 인한 중복 배치 (6.5절) | 완료 | `replaceCourseAssignments` id 기반 diff로 재작성 |
| 캘린더 일정 상세 — 과제 편집/신규 연결/과목 재선택 (6.6절) | 완료 | |
| 일정 제목 `[과목명]` 표시를 저장 대신 실시간 계산으로 전환 (6.7절) | 완료 | 레거시 데이터 정리 마이그레이션(0016) 포함 |
| 업로드 UX(드래그·붙여넣기), AI 이미지 리사이즈, 퀵애드 사진 여러 장 병합 인식 (6.8절) | 완료 | |
| 리포트 이미지로 캡처해 공유/저장, 피드백 보내기 | 완료 | |
| UI 디자인 시스템 정립, 전역 로딩 상태 통일, PWA 앱 바로가기, 연필→체크 편집 흐림 피드백 (7절) | 완료 | |
| 총 학습시간 산정·과목별 가중치 배분(`W_i=I_i×A_i×U_i`)·모드 다각화·간격 복습 (4.2~4.6절) | 설계 완료, 착수 예정 | 다음 라운드 최우선 과제 — 팀 내부 PDF 설계자료 반영 |
| 빈 시간 탐색 구조 개선 (4.8절) | 설계 완료, 착수 예정 | |

> 위 상태는 설계 문서 기준이며, 실제 커밋 반영 여부는 저장소 히스토리를 기준으로 확인.

---

## 10. 검증 방법론

- **지표 정의**: README의 표(배치 실행률, 2주 재방문율, 배치 이유 노출 효과, 캘린더 통합 사용률)를 실제 쿼리로 집계한다. 배치 이유 노출 효과는 가입 순서 기준으로 실험군을 나눠(`profiles.experiment_group`), 이유가 보이는 그룹과 가려진 그룹의 배치 실행률을 비교하는 A/B 방식으로 측정한다.
- **파일럿 운영**: 소규모(30~50명) 학생 네트워크를 대상으로 최소 2주 운영한다. 모집은 팀이 이미 관계를 맺고 있는 학생들을 통해 진행하고, 이전에 수행한 학습 습관 설문 결과를 온보딩 기본값(기본 선호 시간대, 기본 하루 학습량) 설계에 참고한다.
- **다음 설계로의 연결**: 정식 파일럿 전에도 친구·동료에게 먼저 공유해 받는 사용 후기와 이전에 진행했던 학습 습관 설문 결과를 4.4절의 모드별 기본 가중치 설계에 참고한다. 파일럿에서 쌓인 완료율·재구성 빈도·과목별 소요시간 오차는 이후 4.7절의 개인화 보정, 4.3절의 `W_i` 가중치를 다시 튜닝하는 데 사용한다.

---

## 11. 다음 단계 (착수 순서 제안)

리포트·알림·캘린더 연동에 이어 과목 관리(수정/삭제/대체 과제)와 자동 배치 버그, UI 정비까지 자리를 잡은 지금, 남은 과제는 스케줄링 엔진 자체의 고도화에 집중되어 있다.

1. 4.3절 총 학습시간 산정(`총 공부가능시간 × 일정 강도`)과 과목별 가중치 배분(`W_i = I_i × A_i × U_i`, `T_i = T_min,i + T_remaining × W_i/ΣW`)을 실제 배선 — 이번 라운드 최우선 과제
2. 4.2절 "수면 시간" 입력을 온보딩/설정에 추가하고, 4.5절 탐색 범위(지금은 고정 08:00~23:00)를 사용자별 수면 시간 기준으로 좁히기
3. 4.4절 모드 다각화(학습강도 상/하), 4.6절 간격 복습
4. 4.7절 개인화 보정 계수(`A_i`)를 `placeStudyBlocks`의 실제 계산에 연결 (표본 5건 이상인 사용자부터)
5. 4.8절 빈 시간 탐색 구조 개선 — 배치·재배치 요청이 잦아지는 시점에 우선순위 상향
6. 파일럿 모집·운영, 지표 집계, 그 결과로 스케줄링 엔진 가중치 재조정
