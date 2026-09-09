# Snoti — Implementation

`README.md`가 무엇을, 왜 만드는지를 설명한다면, 이 문서는 그걸 어떻게 만들었고/만들고 있는지를 설명한다. 데이터 모델, 모듈 구조, 그리고 이 프로젝트의 핵심인 스케줄링 알고리즘을 코드 수준까지 풀어썼다.

---

## 1. 시스템 구성

```
Client (Next.js App Router, PWA)                    ▲ Web Push (VAPID)
   │  fetch                                          │
   ▼                                                  │
API Routes (src/app/api/**)  ──── Anthropic API (강의계획서/이미지/자연어 분석)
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
   └──1:N── calendar_imports     (가져온 외부 캘린더 소스, schedule_blocks.calendar_import_id로 참조됨)
```

| 테이블 | 역할 |
|---|---|
| `profiles` | 사용자 프로필. 표시이름·친구코드·선호 학습시간대(`preferred_study_windows`)·하루 최대 학습시간(`preferred_daily_max_minutes`) |
| `courses` | 과목. 교수명, 중간/기말고사 일정, 평가비율 |
| `course_meetings` | 과목별 주간 수업시간(요일·시작·종료) — 빈 시간 계산의 기준이 되는 고정 일정 |
| `assignments` | 과제/시험. 과목에 종속, 마감일 |
| `semesters` | 학기 시작일/종료일 |
| `schedule_blocks` | 실제 배치된 일정 블록(수업/학습/개인/루틴). 완료 여부·실제 소요시간·`placement_reasons`(배치 이유) 기록 |
| `quick_tasks` | 과목과 무관한 빠른 입력 항목(동아리/약속/기타), 분류·마감·예상시간 저장 |
| `fatigue_checkins` | 하루 1건, 그날의 컨디션(1~5점) |
| `user_scheduling_stats` | 사용자별 소요시간 보정 계수, 완료율 높은 요일/시간대 |
| `streak_activity` | 하루 1건, 그날 학습했는지 기록 |
| `friendships`, `cheers` | 친구 관계, 응원 기록 |
| `notifications` | 인앱 알림함의 원본 데이터. `type`(friend_request/friend_accepted/cheer/daily_reminder), `is_read`, 발생시킨 사용자(`actor_user_id`). 클라이언트가 직접 insert하지 않고 트리거로만 생성됨 |
| `push_subscriptions` | 사용자별 브라우저 푸시 구독 정보(endpoint, 키). 로그아웃/구독 해제 시 삭제 |
| `calendar_imports` | 가져온 외부 캘린더 소스(라벨, URL, 마지막 동기화 시각). `schedule_blocks.calendar_import_id`로 어떤 일정이 어느 소스에서 왔는지 추적 |

`schedule_blocks`에는 가져온 외부 일정을 표시하기 위한 컬럼 두 개가 추가됐다: `calendar_import_id`(어느 가져오기에서 왔는지)와 `external_uid`(원본 ICS의 UID — 사용자·UID 조합에 유니크 인덱스를 걸어, 같은 캘린더를 다시 동기화해도 중복 생성 없이 upsert된다).

---

## 3. 핵심 모듈

| 경로 | 역할 |
|---|---|
| `src/lib/syllabus/extract.ts`, `schema.ts` | 강의계획서 PDF → 과목/시험/과제/평가비율/수업시간 구조화 (Claude API) |
| `src/lib/quickadd/extract.ts`, `schema.ts` | 음성/사진/텍스트 → 과제·일정 구조화 |
| `src/lib/scheduling/placeStudyBlocks.ts` | **스케줄링 엔진 본체** — 아래 4장에서 상세 설명 |
| `src/lib/scheduling/computeUserStats.ts` | 완료 기록 → 개인화 보정 계수 계산 (순수 함수) |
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
3. 오늘부터 마감 전날까지, 하루 08:00~23:00을 30분 단위로 훑어 빈 슬롯을 탐색 — `preferredWindows`가 있으면 그 시간대를 먼저 훑고, 부족하면 전체 범위로 확장
4. `recentAvgFatigue`가 높은 날은 그날의 유효 `dailyMaxMinutes`를 낮춰서 계산
5. 배치마다 `placement_reasons`에 근거를 태깅: `마감`, `중요도`, `빈시간`, `선호시간`
6. 결과에 `stats`(고려한 과제 수, 검토한 빈 시간 후보 수, 피한 충돌 수)를 함께 반환 — 배치 결과 화면의 "AI 작업 요약"에 그대로 노출된다

이 6단계가 지금 실제로 배포되어 있는 전부다. 알림·리포트·캘린더 연동 같은 주변 기능들이 이번 라운드에서 자리를 잡은 지금, 다음 라운드의 무게중심은 이 엔진 자체를 더 정교하게 만드는 쪽으로 옮겨간다 — Snoti의 핵심 가치가 "언제·얼마나·어떤 순서로"의 계산을 대신해주는 것이라면, 그 계산이 얼마나 정교한지가 곧 제품의 경쟁력이기 때문이다. 아래 4.2~4.6은 지금의 2단 정렬(마감일 → 평가비율)을 다요인 스코어링·다중 모드·간격 복습·탐색 성능까지 확장하는 설계이며, 다음 개발 라운드의 최우선 과제로 잡고 있다.

### 4.2 우선순위를 다중 요인 스코어로 확장

지금은 "마감일 → 평가비율" 2단 정렬이다. 이를 하나의 가중합 스코어 함수로 일반화하면, 요인을 추가하거나 모드별로 가중치를 다르게 줄 수 있다.

```ts
function priorityScore(task: Task, ctx: ScoringContext): number {
  const urgency = 1 / (daysUntil(task.dueDate) + 1);       // 마감이 가까울수록 급격히 증가
  const weight = task.gradeWeight / 100;
  const userImportance = task.userStarRating / 5;           // 사용자가 별점으로 지정한 중요도
  const difficulty = ctx.courseDifficulty[task.courseId] ?? 0.5; // 실제/예상 소요시간 비율로 추정

  return (
    ctx.weights.deadline * urgency +
    ctx.weights.gradeWeight * weight +
    ctx.weights.userImportance * userImportance +
    ctx.weights.difficulty * difficulty
  );
}
```

`courseDifficulty`는 4.5절의 개인화 보정 계수에서 이미 계산하는 "실제소요시간/예상시간" 평균을 그대로 재사용한다 — 실제로 오래 걸리는 과목일수록 여유 있게 먼저 배치되도록 만드는 요인이다.

### 4.3 모드 다각화

`ctx.weights`를 프로파일로 분리하면, 하나의 스코어 함수로 여러 배치 전략을 표현할 수 있다.

| 모드 | 가중치 특징 | 용도 |
|---|---|---|
| 마감 중심(기본) | `deadline` 비중 높음, 균등 분산 | 평상시 기본값 |
| 학습강도 "상" | `deadline` 비중을 더 높이고 `dailyMaxMinutes` 상향 | 시험이 임박했거나 몰아서 끝내고 싶을 때 |
| 학습강도 "하" | `deadline` 비중을 낮추고 세션을 더 잘게 분할 | 부담을 줄이고 싶을 때 |
| 시험 강화 모드 | 시험 D-14부터 해당 과목 가중치에 시간 감쇠 부스트 적용 | 시험 2주 전 자동 전환 |

시험 강화 모드의 부스트 함수:

```ts
function examBoost(daysLeft: number, boostFactor = 0.6): number {
  if (daysLeft > 14) return 1;
  return 1 + ((14 - daysLeft) / 14) * boostFactor; // 시험이 가까울수록 최대 1.6배까지 가중
}
```

### 4.4 간격 복습(spaced repetition) — 새로운 배치 대상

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

### 4.5 실행 데이터 기반 개인화 (피드백 루프)

완료 기록이 쌓이면 배치가 조정된다:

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

### 4.6 빈 시간 탐색 구조 개선

현재는 학기 전체를 30분 단위로 선형 스캔한다(O(일수 × 하루 슬롯 수)). 학기 중 배치·재배치가 잦아질수록(매주 수십 건) 이 비용이 누적된다. 개선 방향은 사용자별 "가용 슬롯 목록"을 시작 시각 기준으로 정렬된 배열로 유지하고, 새 배치·완료·재구성이 있을 때마다 그 구간만 갱신 + 이분 탐색으로 첫 빈 구간을 찾는 방식이다. 슬롯을 검사할 때마다 전체 범위를 다시 훑지 않아도 되므로, 배치 요청이 잦아지는 학기 중반 이후에 체감 속도 차이가 커진다.

### 4.7 배치와 재구성의 통합

최초 배치(`/api/schedule/generate`)와 미완료 재구성(`previewRebalance`/`confirmRebalance`)은 트리거는 다르지만 "현재 상태를 입력받아 최선의 배치를 반환한다"는 계산 자체는 동일하다. 두 진입점이 4.2절의 스코어링 함수와 4.6절의 슬롯 탐색 모듈을 공유하도록 유지해, 모드 추가나 가중치 조정이 배치·재배치 양쪽에 한 번에 반영되게 한다. 새 과제 추가, 개인 일정 변경, 미완료, 컨디션 저하 — 트리거 종류와 무관하게 같은 엔진이 재계산한다.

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

---

## 6. API 엔드포인트

| 엔드포인트 | 메서드 | 역할 |
|---|---|---|
| `/api/syllabus/analyze` | POST | 강의계획서 PDF 분석 |
| `/api/quickadd/analyze` | POST | 빠른 입력(텍스트/사진) 분석 |
| `/api/schedule/generate` | POST | 스케줄링 엔진 호출 — 최초 배치 |
| `/api/checkins` | POST | 오늘의 컨디션 체크인 저장 |
| `/api/calendar/export.ics` | GET | 현재 일정을 표준 캘린더 파일로 내보내기 (사용자가 버튼을 눌렀을 때만 호출되는 옵트인 방식) |
| `/api/calendar/import` | POST | ICS 파일/URL을 개인 일정으로 가져오기 (마찬가지로 옵트인, 수동 동기화) |
| `/api/push/subscribe`, `/api/push/unsubscribe` | POST | 웹 푸시 구독 등록/해제 |
| `/api/notifications/webhook` | POST | Supabase Database Webhook 전용 — 사용자가 직접 호출하지 않음, 실제 푸시 발송 트리거 |
| `/api/reminders/daily-focus` | POST | 하루 1회 리마인더 생성 (cron 전용) |

---

## 7. 구현 현황

| 영역 | 상태 | 비고 |
|---|---|---|
| 회원가입/로그인, 학기 설정, 강의계획서 업로드·추출 | 완료 | 익명 계정 → 이메일 계정 승격 방식 |
| 빠른 입력(음성/사진/텍스트), AI 일정 배치, 배치 확인 | 완료 | 마감일·평가비율·빈 시간 기준 규칙 기반 배치 |
| 홈 대시보드, 집중 모드, 완료 피드백, 미완료 재구성, 스트릭 | 완료 | |
| 친구 기능(요청/수락, 스트릭·집중 상태 조회, 응원) | 완료 | |
| 선호 학습시간대·컨디션 체크인 반영 (4.1절) | 완료 | `placeStudyBlocks`가 실제로 소비 |
| AI 작업 요약(배치 근거 수치화), 문구 개편 | 완료 | |
| 완료 기록 기반 개인화 보정 (4.5절) | 계산은 완료, 배치 반영은 다음 단계 | `computeUserStats`는 구현·실시간 갱신됨. 배치 로직에서 보정 계수를 읽어 쓰는 배선만 남음 |
| 캘린더 내보내기(.ics) | 완료 | |
| 리포트 탭 상시화 (하단 네비게이션 개편 + FAB 공통화) | 완료 | |
| 알림 인프라 (인앱 알림함 + 웹 푸시), 친구요청·응원·리마인더 알림 (5.1절) | 완료 | 실제 발송은 배포 후(Database Webhook은 공개 도메인 필요) 재확인 예정 |
| 캘린더 가져오기(import) (5.2절) | 완료 | |
| 다중 모드 스코어링·시험 강화·간격 복습 (4.2~4.4절) | 설계 완료, 착수 예정 | 다음 라운드 최우선 과제 |
| 빈 시간 탐색 구조 개선 (4.6절) | 설계 완료, 착수 예정 | |

> 위 상태는 설계 문서 기준이며, 실제 커밋 반영 여부는 저장소 히스토리를 기준으로 확인.

---

## 8. 검증 방법론

- **지표 정의**: README의 표(배치 실행률, 2주 재방문율, 배치 이유 노출 효과, 캘린더 통합 사용률)를 실제 쿼리로 집계한다. 배치 이유 노출 효과는 가입 순서 기준으로 실험군을 나눠(`profiles.experiment_group`), 이유가 보이는 그룹과 가려진 그룹의 배치 실행률을 비교하는 A/B 방식으로 측정한다.
- **파일럿 운영**: 소규모(30~50명) 학생 네트워크를 대상으로 최소 2주 운영한다. 모집은 팀이 이미 관계를 맺고 있는 학생들을 통해 진행하고, 이전에 수행한 학습 습관 설문 결과를 온보딩 기본값(기본 선호 시간대, 기본 하루 학습량) 설계에 참고한다.
- **다음 설계로의 연결**: 정식 파일럿 전에도 친구·동료에게 먼저 공유해 받는 사용 후기와 이전에 진행했던 학습 습관 설문 결과를 4.2절의 모드별 기본 가중치 설계에 참고한다. 파일럿에서 쌓인 완료율·재구성 빈도·과목별 소요시간 오차는 이후 4.5절의 개인화 보정, 4.2절의 가중치를 다시 튜닝하는 데 사용한다.

---

## 9. 다음 단계 (착수 순서 제안)

리포트·알림·캘린더 연동까지 자리를 잡은 지금, 남은 과제는 스케줄링 엔진 자체의 고도화에 집중되어 있다.

1. 4.2~4.4절 스코어링 다중 요인화, 모드 다각화(학습강도 상/하), 시험 강화 모드, 간격 복습 — 이번 라운드 최우선 과제
2. 4.5절 개인화 보정 계수를 `placeStudyBlocks`의 실제 계산에 연결 (표본 5건 이상인 사용자부터)
3. 4.6절 빈 시간 탐색 구조 개선 — 배치·재배치 요청이 잦아지는 시점에 우선순위 상향
4. Next.js 보안 패치 반영, `npm run lint`/`npm run build` 통과 확인 후 배포 — 배포 후 웹 푸시(Database Webhook) 실제 발송 재확인
5. 파일럿 모집·운영, 지표 집계, 그 결과로 스케줄링 엔진 가중치 재조정
