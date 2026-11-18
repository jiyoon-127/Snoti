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
   ├── DB 트리거(친구요청/수락) ─────────────┐
   ├── Vercel Cron(하루 1회: 아침 요약·저녁 리마인더) ─┼─▶ notifications 테이블 ──▶ Database Webhook
   └── Supabase pg_cron(5분마다: 집중 시작 알림) ─────┘        ──▶ /api/notifications/webhook ──▶ web-push 발송
```

- 인증: 이메일/비밀번호 또는 Google 로그인. 로그인하지 않으면 `src/proxy.ts`(Next.js 16의 middleware)가 `/login`으로 보낸다(예전의 익명 자동 로그인은 배포 링크를 외부에 공유하면서 없앴다). 로그인은 됐지만 현재 버전의 개인정보 동의 기록(`user_metadata.privacy_consent`)이 없으면 `/consent`로 보낸다(8.7절). 비밀번호 찾기·인증 메일 재발송은 8.8절.
- 모든 테이블에 RLS(Row Level Security)가 적용되어 있어, 클라이언트에서 직접 Supabase를 호출해도 본인 데이터만 조회/수정된다.
- AI 호출이 필요한 경로(`/api/syllabus/analyze`, `/api/quickadd/analyze`)는 개발 중 비용 발생을 막기 위한 목(mock) 모드를 지원한다 (`AI_MOCK_MODE` 플래그, `.env.local`의 `MOCK_AI`로 제어).
- AI 호출은 `generateContentWithRetry`(`src/lib/gemini.ts`)로 감싸 429/503(무료 요금제 한도·일시 과부하)이면 1.5초 뒤 한 번 다시 시도한다.
- 알림: 친구 요청·수락·응원이 발생하면 Postgres 트리거가 `notifications` 테이블에 행을 남기고, 이 insert를 구독하는 Supabase Database Webhook이 서버 라우트를 호출해 실제 웹 푸시를 보낸다. 클라이언트 코드(`sendFriendRequest`/`sendCheer` 등)는 기존 그대로 DB에 쓰기만 하면 되고, 알림 발송은 DB 레이어에서 자동으로 일어난다 — 푸시 권한이 없는 사용자에게도 `notifications` 행 자체는 남으므로 인앱 알림함은 항상 동작한다.

---

## 2. 데이터 모델

```
profiles ──1:N── courses ──1:N── assignments
   │                │
   │                └──1:N── course_meetings   (주간 수업시간, 빈 시간 계산의 기준)
   │
   ├──1:N── routines ──1:N── routine_meetings   (과목 아닌 반복 일정 — 과외/동아리 등)
   ├──1:N── semesters          (현재는 사용자당 1개 학기만 지원)
   ├──1:N── schedule_blocks    (course_id·assignment_id·routine_id 모두 선택적으로 참조)
   ├──1:N── quick_tasks        (course_id 선택적 — 과목 무관 항목도 저장)
   ├──1:N── streak_activity
   ├──1:N── fatigue_checkins   (하루 1건)
   ├──1:N── class_checkin_dismissals  (수업 끝난 뒤 "새 과제 있었나요?" 카드를 "없었어요"로 닫은 기록)
   ├──1:1── user_scheduling_stats
   ├──N:N── friendships / cheers (friend_code 기반)
   ├──1:N── notifications        (친구요청/수락·아침 요약·저녁 리마인더·집중 시작 — 트리거/크론으로 자동 생성)
   ├──1:N── focus_start_alerts   (보낸 집중 시작 알림과 사용자의 반응 — 8.6절)
   ├──1:N── client_errors        (참가자 화면에서 난 오류 — insert만 가능, 팀만 조회, 8.7절)
   ├──1:N── push_subscriptions   (기기별 웹 푸시 구독)
   ├──1:N── calendar_imports     (가져온 외부 캘린더 소스, schedule_blocks.calendar_import_id로 참조됨)
   ├──1:N── calendar_import_course_mappings  (가져온 일정의 external_category ↔ 과목 수동 매핑)
   ├──1:N── feedback             (설정 화면에서 보낸 자유 서술형 피드백 — insert만 가능, 팀만 조회)
   └──1:N── app_visits           (하루 1건, 앱을 연 날 — 2주차 재방문율 지표용)
```

| 테이블 | 역할 |
|---|---|
| `profiles` | 사용자 프로필. 표시이름·친구코드·선호 학습시간대(`preferred_study_windows`)·하루 최대 학습시간(`preferred_daily_max_minutes`)·기본 수업 길이(`preferred_class_duration_minutes`, 기본 75분 — 수업 시간을 저장할 때마다 마지막으로 쓴 길이로 갱신돼 다음 입력의 기본값이 된다)·수면 시간(`bedtime`/`wake_time`, "HH:mm", 입력 안 하면 null — 4.5절)·파일럿 실험 그룹(`experiment_group` — A/B 실험을 접어 지금은 화면에서 쓰지 않음, 11절)·알림 종류별 수신 여부(`notify_focus_start`/`notify_morning_summary`/`notify_evening_reminder`/`notify_friends`)와 집중 시작 알림 자동 끄기 기록(`focus_start_enabled_at`/`focus_start_auto_off_at`, 8.6절) |
| `courses` | 과목. 교수명, 중간/기말고사 일정, 평가비율(중간/기말/과제/기타), 학점·성적(`credit_hours`/`grade`, 둘 다 선택 입력), 시험 대비 플랜 입력값(`midterm_scope`/`midterm_estimated_hours`/`final_scope`/`final_estimated_hours`, 6.11절) |
| `course_meetings` | 과목별 주간 수업시간(요일·시작·종료) — 빈 시간 계산의 기준이 되는 고정 일정 |
| `routines` / `routine_meetings` | 과목은 아니지만 매주 반복되는 일정(과외·동아리 등). `courses`/`course_meetings`와 같은 구조를 쓰되 시험·평가비율·과제 같은 과목 전용 필드가 없다(6.9절) |
| `assignments` | 과제/시험. 과목에 종속, 마감일. 시험이 리포트 등으로 대체되면 `"중간고사 대체 과제"` 같은 이름으로 이 테이블에 들어가고 `courses.midterm_date`는 null이 된다. 같은 과목·같은 마감일의 다른 과제를 가리킬 수도 있는 자기참조 FK `possible_duplicate_of_assignment_id`(6.10절), 캘린더 동기화가 자동 생성한 과제인지 표시하는 `created_from_calendar_import_id`(해당 `calendar_imports` 행이 지워지면 cascade로 같이 삭제) |
| `semesters` | 학기 시작일/종료일 |
| `schedule_blocks` | 실제 배치된 일정 블록(수업/학습/개인/루틴). 완료 여부·실제 소요시간·체감 난이도(`perceived_difficulty`, 1~3)·`placement_reasons`(배치 이유) 기록. 가져온 외부 일정의 과목 코드(`external_category`)와 그 일정이 가리킬 수도 있는 기존 과제(`possible_duplicate_of_assignment_id`), 마지막 동기화 시점의 원본 제목/시각 스냅샷(`external_title`/`external_starts_at`/`external_ends_at`, 6.14절) |
| `quick_tasks` | 과목과 무관한 빠른 입력 항목(동아리/약속/기타), 분류·마감·예상시간 저장 |
| `fatigue_checkins` | 하루 1건, 그날의 컨디션(1~5점) |
| `class_checkin_dismissals` | "수업 끝났는데 새 과제 있었나요?" 체크인 카드를 "없었어요"로 닫은 기록. `(user_id, course_id, class_ends_at)` 단위라 같은 회차에는 다시 안 뜨고, 캘린더 동기화가 그 과목 과제를 대신 채워주고 있으면 카드 자체를 안 띄운다(6.13절) |
| `user_scheduling_stats` | 사용자별 소요시간 보정 계수, 완료율 높은 요일/시간대 |
| `streak_activity` | 하루 1건, 그날 학습했는지 기록 |
| `app_visits` | 하루 1건, 그날 앱을 열었는지 기록 — 공부는 안 하고 열기만 한 날도 남는다(재방문율 지표용, 11절) |
| `friendships`, `cheers` | 친구 관계, 응원 기록 |
| `notifications` | 인앱 알림함의 원본 데이터. `type`(friend_request/friend_accepted/daily_reminder/today_summary/focus_start — 응원은 0036에서 알림에서 뺐다), 문구가 매번 달라지는 타입의 값(`payload`), `is_read`, 발생시킨 사용자(`actor_user_id`). 클라이언트가 직접 insert하지 않고 트리거·크론(서버)으로만 생성됨 |
| `focus_start_alerts` | 집중 시작 알림 한 건 = 한 행. 보낸 공부(`block_id`)와 그때의 시작 시각, 집중 모드를 연 시각(`acted_at`)·알림을 눌러서 들어왔는지(`opened_from_alert`), 판단 결과(`outcome`: pending/acted/ignored/void). "5번 연속 무시하면 끄기"와 파일럿의 알림 효과 분석에 쓴다(8.6절) |
| `client_errors` | 참가자 화면에서 난 오류 — 어디서(`source`: voice/photo/home/page …), 다듬은 오류 문장(이메일 가림, 300자), 화면 경로(쿼리 제외), 기기 종류. 입력 내용·녹음·사진은 남기지 않는다. RLS가 insert만 허용(8.7절) |
| `push_subscriptions` | 사용자별 브라우저 푸시 구독 정보(endpoint, 키). 로그아웃/구독 해제 시 삭제 |
| `calendar_imports` | 가져온 외부 캘린더 소스(라벨, URL, 마지막 동기화 시각). `schedule_blocks.calendar_import_id`로 어떤 일정이 어느 소스에서 왔는지 추적 |
| `calendar_import_course_mappings` | KLMS처럼 이벤트마다 과목 코드(`CATEGORIES`)를 붙여주는 캘린더에서, "이 코드 = 이 과목"을 사용자가 한 번 지정해두면 다음 동기화부터 자동으로 그 과목에 분류되게 하는 매핑(`(user_id, external_category)` 유니크, 6.14절) |
| `feedback` | 설정 화면 "피드백 보내기"에서 온 자유 서술형 텍스트 + 어느 화면에서 보냈는지(`page_path`). RLS가 insert만 허용하고 select 정책이 없어 본인도 자기 글을 다시 못 읽음(팀이 DB에서 직접 확인) |

`schedule_blocks`에는 가져온 외부 일정을 표시하기 위한 컬럼 두 개가 추가됐다: `calendar_import_id`(어느 가져오기에서 왔는지)와 `external_uid`(원본 ICS의 UID — 사용자·UID 조합에 유니크 인덱스를 걸어, 같은 캘린더를 다시 동기화해도 중복 생성 없이 upsert된다).

---

## 3. 핵심 모듈

| 경로 | 역할 |
|---|---|
| `src/lib/syllabus/extract.ts`, `schema.ts` | 강의계획서 PDF/.docx → 과목/시험/과제/평가비율/수업시간 구조화 (Google Gemini API). .docx는 `mammoth`로 먼저 텍스트만 추출해 텍스트 파트로 넘긴다(.hwp는 미지원). AI는 한 번 부르고, `review.ts`가 날짜·시각·요일·평가 비율 형식을 코드로 검사·정리한다(`2026.10.20`→`2026-10-20`, `9:00`→`09:00`, 0.3→30 등). 못 고친 항목이 있을 때만 그 항목을 한 번 더 묻고(시간이 남을 때), 그래도 안 되면 그 항목만 비워 "확인 필요"로 둔다 — 예전엔 한 항목만 틀려도 과목 전체가 추출 실패였다(2026-11-18) |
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
| `src/lib/scheduling/examSubstitute.ts` | `MIDTERM_SUBSTITUTE_TITLE`/`FINAL_SUBSTITUTE_TITLE` 상수 — "시험 대신 과제로 대체"가 만드는 과제 제목을 한 곳에서 관리해, 과목 상세·시험 탭·월별/일별 캘린더·홈 카드가 전부 같은 기준으로 "이 과제가 사실은 시험을 대신하는지"를 판정한다(6.11절) |
| `src/lib/scheduling/courseColors.ts` | `buildCourseColorIndexMap(courseIds)` — 과목 생성 순서를 기준으로 과목마다 색상 인덱스를 고정해, 학기 탭 과목 카드와 주별 캘린더가 같은 과목에 항상 같은 색을 쓰게 한다(7.5절) |
| `src/lib/scheduling/syncCalendarImport.ts` | 캘린더 재동기화 공통 로직 — 원본이 실제로 바뀐 이벤트만 DB에 반영하는 diff 비교(`sameInstant`)를 포함한다(6.14절) |
| `src/lib/scheduling/duplicateDetection.ts` | 과제/일정 중복 후보 판단 — 같은 과목·같은 마감일(assignments), 가져온 일정과 기존 과제(schedule_blocks) 양쪽에서 공용으로 쓰는 비교 로직 |
| `src/lib/supabase/examHub.ts` | 과목별로 "지금 챙겨야 할 시험"(중간고사 전엔 중간고사, 그 다음엔 기말고사) 하나씩만 골라 시험 탭 목록을 만든다(6.11절) |
| `src/lib/supabase/examPlan.ts` | 시험 대비 플랜 — `placeStudyBlocks`를 재사용해 "시험범위/예상시간" 입력값을 분산 학습 세션으로 미리보기(`previewExamPlan`)하고, 확정 시에만 저장(`confirmExamPlan`)한다(6.12절) |
| `src/lib/supabase/classCheckinDismissals.ts` | "수업 끝난 뒤 새 과제 체크인" 카드의 닫기 기록 조회/저장(6.13절) |
| `src/lib/supabase/routines.ts` | 정기 일정(과목 아닌 반복 일정) CRUD — 저장/수정/삭제 시 `schedule_blocks`도 과목과 동일한 안전 순서로 함께 정리한다(6.9절) |
| `src/components/features/syllabus/AssignmentDuplicateBanner.tsx` | 같은 과목·같은 마감일의 과제 두 개가 중복일 수 있다고 안내하고, 둘 중 하나를 지우거나 "중복 아님"으로 넘기는 배너(6.10절) |
| `src/app/(main)/assignments/*` | 과제 모아보기 — 마감이 지나지 않은 전체 과제 목록과, 과제 하나를 눌렀을 때의 상세/수정 화면(6.10절) |
| `src/app/(main)/exams/*` | 시험 탭 — 과목별 "지금 챙겨야 할 시험" 목록과, 시험 하나를 눌렀을 때의 대비 플랜 화면(6.11~6.12절) |
| `src/lib/supabase/*.ts` | 테이블별 조회/저장 함수 (courses, scheduleBlocks, quickTasks, checkins, profile, friends, report, rebalance …) |
| `src/app/api/schedule/generate/route.ts` | 스케줄링 엔진 호출 API — 최초 배치. `dryRun` 플래그로 저장 없이 미리보기만 할 수 있다(7.6절) |
| `src/app/api/checkins/route.ts` | 컨디션 체크인 저장 |
| `src/app/api/calendar/export.ics/route.ts` | 표준 캘린더 파일(.ics) 내보내기 |
| `src/app/api/calendar/import/route.ts` | ICS 파일/URL 파싱 → `calendar_imports` upsert → `schedule_blocks`에 개인 일정으로 upsert |
| `src/lib/supabase/notifications.ts` | 인앱 알림함 조회/읽음 처리 (`loadNotifications`, `loadUnreadCount`, `markRead`) |
| `src/app/api/push/subscribe`, `unsubscribe/route.ts` | 웹 푸시 구독 등록/해제 |
| `src/app/api/notifications/webhook/route.ts` | Supabase Database Webhook 수신 → `web-push`로 실제 발송 (사용자가 직접 호출하지 않음) |
| `src/app/api/reminders/daily-focus/route.ts` | 저녁 리마인더(21시) — 그날 아무것도 안 한 사람에게만, 스트릭이 있으면 "N일째 이어가는 중" (cron 전용, 8.6절) |
| `src/app/api/reminders/daily-summary/route.ts` | 아침 요약(8시) — 오늘 일정 + 내일 마감 과제 + 공부 시간이 안 잡힌 과제 (cron 전용, 8.6절) |
| `src/app/api/reminders/focus-start/route.ts` | 집중 시작 알림 — 5분마다 지난 알림 판단 → 무시 5번이면 끄기 → 곧 시작하는 공부에 알림 (pg_cron 전용, 8.6절) |
| `src/lib/notifications/focusStart.ts` | 집중 시작 알림 규칙(보낼 공부 고르기·반응 판단·자동 끄기) — 순수 함수 |
| `src/lib/notifications/messageFor.ts` | 알림 타입별 문구와 눌렀을 때 열 화면(`notificationUrl`) — 인앱 알림함과 푸시 발송이 공용 |
| `src/lib/supabase/notificationPreferences.ts` | 알림 종류별 수신 설정 조회/저장, 집중 모드 진입 시 알림 반응 기록 |
| `src/lib/scheduling/appointmentRebalance.ts` | **공부 일정 여러 개를 한꺼번에 옮기는 계산**(`planStudyBlockMoves`) + 약속과 겹치는 공부 찾기 — 순수 함수(8.3절) |
| `src/lib/supabase/studyBlockMoves.ts` | 위 계산의 DB 쪽 도우미 — 일정·과제 마감 불러오기, 옮긴 결과 저장(제자리 이동 / 새로 만들기) |
| `src/lib/supabase/appointmentRebalance.ts`, `missedStudy.ts` | 약속 사전 재배치(8.2절), 못 한 공부 다시 배치(8.3절) |
| `src/lib/supabase/assignmentPlacement.ts` | 과제 단위 공부 시간 잡기·남은 일정 지우기·마감 앞당김 시 옮기기·마지막 공부 확인(8.4절) |
| `src/lib/errorReporting.ts`, `src/lib/consent.ts` | 오류 자동 기록(개인정보 제거·도배 방지), 개인정보 동의서 문구·버전(8.7절) |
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
  todayFatigueScore?: number | null; // 오늘 컨디션 체크 (1 쌩쌩 ~ 5 많이 지침)
};

function placeStudyBlocks(input: PlacementInput): PlacementResult
```

처리 순서:

1. `tasks`를 마감일 오름차순 → 동일 마감일이면 평가비율 내림차순으로 정렬
2. 90분을 넘는 학습량은 50분 세션 여러 개로 분할하고, 남은 시간은 마지막 세션으로 둔다(예: 240분 → 50·50·50·50·40)
3. 오늘(또는 학기 시작일 중 늦은 쪽)부터 마감 전날(또는 학기 종료일 중 이른 쪽)까지, 하루 08:00~23:00을 30분 단위로 훑어 빈 슬롯을 탐색 — `preferredWindows`가 있으면 그 시간대를 먼저 훑고, 부족하면 전체 범위로 확장. 단 마감일이 오늘·내일이라 "전날까지"로는 탐색 범위가 아예 안 남으면 마감일 당일까지는 예외적으로 허용한다(안 그러면 마감 임박 과제가 빈 시간이 있어도 항상 배치 실패로 떨어지는 버그가 있었음)
4. 이미 확정된 일정(수업 등)이나 다른 학습 세션과는 앞뒤로 최소 60분(`BUFFER_MINUTES`)을 띄워서 배치한다 — 세션끼리 거의 붙어서 하루가 빡빡해 보이지 않도록, 세션 사이에 눈에 띄는 빈 시간이 실제로 남는다
5. 오늘의 상한 = `dailyMaxMinutes` × 컨디션 배수 − 오늘 이미 잡힌 공부(`fixedBlocks`의 tone이 study인 것). 컨디션 배수는 😄 1.1 · 🙂 1.05 · 😐 1 · 😮‍💨 0.9 · 🥱 0.85, 체크 안 한 날은 1(`conditionMultiplier`). 사용자가 알아챌 만큼 크게 바꾸지 않고 은근히 조절하려는 팀이 정한 값이다(논문 수치 아님, 2026-11-18). 새로 공부를 잡는 곳(빠른 입력·과제 공부 시간 잡기·학기 일정 만들기·시험 계획)만 컨디션과 tone을 넘기고, 이미 잡힌 공부를 옮기는 재배치(못 한 공부·약속·겹침·휴강 되돌리기)는 넘기지 않아 예전과 같다. 예전의 "최근 3일 평균 4 이상이면 −20%"는 이것으로 바꿨다
6. 과목별 체감 난이도 평균이 2.5 이상이면(`courseDifficulty.ts`, 표본 3건 이상) `estimatedMinutes`에 1.2배 보정을 적용
7. 배치마다 `placement_reasons`에 근거를 태깅: `마감`, `중요도`, `빈시간`, `선호시간`
8. 결과에 `stats`(고려한 과제 수, 검토한 빈 시간 후보 수, 피한 충돌 수)를 함께 반환 — 배치 결과 화면의 "AI 작업 요약"에 그대로 노출된다

빠른 입력(`previewQuickTaskPlacement`)에서는 추가로:
- 기본은 나눠서(2번), 예상 시간 옆 "한 번에"를 체크하면 쪼개지 않고 한 덩어리로 넣는다(하루 최대 공부 시간보다 길어도 그 한 덩어리는 허용)
- 마감 전날까지 다 못 넣으면 마감 당일(마감 시각 전)까지 다시 찾는다
- 그래도 모자라면 마감이 더 늦은(또는 마감 없는) 아직 안 한 공부를 뒤로 미루는 안을 만든다(`deadlineSqueeze.ts` — 고정한 공부·시험 공부·옮길 곳 없는 공부는 미루지 않음). 미룰지는 결과 화면에서 사용자가 고르고, 선택은 `pilot_events`에 `deadline_squeeze`로 남는다
- 그래도 못 넣은 시간은 결과 화면에 알려주고, 그 시간만 직접 고를 수 있게 한다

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

**구현 현황:** 이 절의 가중 배분(`W = I × A × U`, 상한 도달 몫 재분배, 초기 배정 65% 보호, 피드백 재조정)은 **시험 대비 플랜**(`planExamStudyBlocks`, `calculateSubjectStudyAllocation`)에 구현되어 있다 — 자세한 동작은 `docs/exam-study-planning.md`. 평상시 과제 자동 배치(`/api/schedule/generate`)는 아직 4.1절의 2단 정렬(마감일 → 평가비율)을 쓴다. 과제마다 예상 학습량 입력이 없어(고정 90분) 배분할 "총량"이 아직 의미가 약하기 때문 — 과제별 예상 시간 입력이 생기면 같은 배분 함수를 재사용한다.

### 4.4 모드 다각화

가중치(`I_i`·`A_i`·`U_i`)의 반영 비율을 프로파일로 분리하면, 하나의 스코어 함수로 여러 배치 전략을 표현할 수 있다.

| 모드 | 가중치 특징 | 용도 |
|---|---|---|
| 마감 중심(기본) | `U_i` 비중 높음, 균등 분산 | 평상시 기본값 |
| 학습강도 "상" | `U_i` 비중을 더 높이고 총 학습시간(일정 강도) 상향 | 시험이 임박했거나 몰아서 끝내고 싶을 때 |
| 학습강도 "하" | `U_i` 비중을 낮추고 세션을 더 잘게 분할 | 부담을 줄이고 싶을 때 |

### 4.5 시간 분배 — 연구 기반 원칙

과목별 총 학습시간(`T_i`)이 정해진 다음 실제 캘린더에 앉히는 단계는, 지금 4.1절에 이미 구현된 로직과 거의 같다: 여러 날짜로 분산하고, 90분을 넘으면 40~60분(목표 50분) 세션으로 쪼개고, 캘린더 빈 시간에 배치한다. 이 분산·분할 방식의 근거는 세 가지 연구 기반 원칙이다 — **분산 학습**(한 번에 몰아 공부하지 않기), **휴식 시간 확보**(연속 학습 사이 회복, 지금의 `BUFFER_MINUTES`), **수면 보호**(수면 시간을 침범하지 않는 hard constraint).

세 가지 모두 구현돼 있다. 수면 보호는 사용자가 설정/학기 직접 입력 화면에서 취침·기상 시각을 넣으면 하루 탐색 범위를 **"기상 1시간 후 ~ 취침 1시간 전"**으로 좁힌다(`studyWindowFromSleep`, 명세서 #26). 자정을 넘겨 자는 경우에도 날짜 단위 탐색 구조상 그날 23:30까지만 쓰고, 범위가 4시간보다 좁게 나오는 이상한 입력이면 고정 범위로 돌아간다. 입력하지 않은 사용자는 기존처럼 08:00~23:00. 자동 배치·빠른 입력·재배치·시험 플랜 네 경로 모두 같은 범위를 쓴다.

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
- 보정 계수는 배치에 연결되어 있다(`loadDurationCorrectionFactor`): 과제 자동 배치는 기본 학습량에, 빠른 입력은 사용자가 시간을 직접 고르지 않았을 때의 기본값에만 곱한다(직접 고른 "1시간"이 다른 길이로 바뀌면 헷갈리므로). 몇 번의 극단적인 기록으로 학습량이 튀지 않도록 0.7~1.5배로 제한한다(명세서 #26)

### 4.8 빈 시간 탐색 구조 개선

현재는 학기 전체를 30분 단위로 선형 스캔한다(O(일수 × 하루 슬롯 수)). 학기 중 배치·재배치가 잦아질수록(매주 수십 건) 이 비용이 누적된다. 개선 방향은 사용자별 "가용 슬롯 목록"을 시작 시각 기준으로 정렬된 배열로 유지하고, 새 배치·완료·재구성이 있을 때마다 그 구간만 갱신 + 이분 탐색으로 첫 빈 구간을 찾는 방식이다. 슬롯을 검사할 때마다 전체 범위를 다시 훑지 않아도 되므로, 배치 요청이 잦아지는 학기 중반 이후에 체감 속도 차이가 커진다.

### 4.9 배치와 재구성의 통합

최초 배치(`/api/schedule/generate`)와 미완료 재구성(`previewRebalance`/`confirmRebalance`)은 트리거는 다르지만 "현재 상태를 입력받아 최선의 배치를 반환한다"는 계산 자체는 동일하다. 두 진입점이 4.3절의 스코어링 함수와 4.8절의 슬롯 탐색 모듈을 공유하도록 유지해, 모드 추가나 가중치 조정이 배치·재배치 양쪽에 한 번에 반영되게 한다. 새 과제 추가, 개인 일정 변경, 미완료, 컨디션 저하 — 트리거 종류와 무관하게 같은 엔진이 재계산한다. 2026-10 라운드에서 "공부 일정 여러 개를 한꺼번에 옮기는" 경우(약속 사전 재배치, 못 한 공부, 마감 앞당김)를 `planStudyBlockMoves` 하나로 모았다(8.3절).

---

## 5. 알림 · 캘린더 가져오기

3차 개발 라운드에서 추가된 두 모듈. 둘 다 "만들어두는 것"과 "실제로 쓰게 만드는 것"이 다른 문제라는 관찰에서 출발했다 — 응원·캘린더 내보내기 기능 자체는 이미 있었지만, 응원을 받은 사람이 그걸 확인할 방법이 없었고 캘린더는 내보내기만 되고 가져오기는 없었다.

### 5.1 알림 — DB 트리거 기반, 인앱 알림함이 항상 우선

친구 요청/수락/응원이 일어나는 지점(`sendFriendRequest`, `acceptFriendRequest`, `sendCheer`)은 코드를 건드리지 않았다. 대신 `friendships`/`cheers` 테이블에 Postgres 트리거(`security definer`)를 걸어, insert/update가 일어나면 자동으로 `notifications` 행이 생기게 했다. 이렇게 하면 나중에 알림을 발생시키는 경로가 늘어나도(예: 다른 화면에서 응원을 보내는 기능이 추가되어도) 트리거가 알아서 처리한다.

`notifications` insert는 Supabase Database Webhook으로 `/api/notifications/webhook`을 호출하고, 이 라우트가 수신자의 `push_subscriptions`를 조회해 `web-push`로 실제 브라우저 푸시를 보낸다. 푸시 발송이 실패하거나(구독 만료 등) 사용자가 알림 권한을 아예 안 줬어도 `notifications` 행 자체는 이미 존재하므로, `친구` 탭의 안 읽은 배지와 `/notifications` 화면은 항상 정상 동작한다 — 푸시는 "있으면 좋은" 추가 경로이고, 인앱 알림함이 기본 경로다.

아침 요약·저녁 리마인더·집중 시작 알림은 트리거가 아니라 크론이 만든다. 보내는 조건과 알림 피로도 조정은 8.6절.

**버그였던 것 — 웹훅이 200을 받았는데 푸시가 안 가던 문제.** `proxy.ts`가 로그인 세션이 없는 요청을 모두 `/login`으로 돌려보내는데, Supabase 웹훅도 세션 없이 오는 요청이라 로그인 화면 HTML을 받고 200으로 끝났다. 웹훅 경로를 크론 경로처럼 로그인 검사에서 빼서 고쳤다(이 경로는 `x-webhook-secret`으로 스스로를 보호한다).

### 5.2 캘린더 가져오기 — 옵트인, 수동 동기화

내보내기(`/api/calendar/export.ics`)와 동일한 원칙을 따른다: 자동/백그라운드 동기화는 하지 않고, 설정 화면에서 사용자가 "지금 동기화"를 눌렀을 때만 그 시점 기준으로 가져온다. ICS 파싱은 직접 구현하지 않고 `node-ical`을 사용했다 — 반복 이벤트(RRULE) 처리까지 직접 짜는 건 이번 라운드 범위를 넘어선다고 판단했다.

가져온 이벤트는 `schedule_blocks`에 `tone='personal'`, `is_ai_placed=false`로 저장되고, 원본 ICS의 UID를 `external_uid`에 함께 저장한다. `(user_id, external_uid)`에 유니크 인덱스를 걸어두어서, 같은 캘린더를 다시 동기화해도 새 행이 늘어나는 대신 upsert된다. 별도의 "가져온 일정" 화면을 만들지 않고 기존 `personal` 톤 스타일을 그대로 재사용했는데, 이렇게 하면 `placeStudyBlocks`가 빈 시간을 찾을 때 이미 이 일정들을 `fixedBlocks`로 인식해서 자동으로 피해간다 — 스케줄링 엔진 쪽 코드는 한 줄도 바꿀 필요가 없었다.

### 5.3 KLMS 등 학교 LMS 연동 — 새 코드 없이 기존 가져오기로 해결

KAIST의 KLMS는 Moodle 기반이라 표준 `/calendar/export.php`에서 "달력 URL 가져옴" 버튼으로 개인용 ICS 구독 URL을 발급한다. 이 URL을 5.2절의 "공개 URL로 캘린더 가져오기"에 그대로 붙여넣으면 되므로, LMS 연동을 위한 별도 코드는 만들지 않았다. 대신 이 URL에는 개인 인증 토큰이 포함돼 있어 외부에 공유하면 안 된다는 점이 사용자에게 잘 안 보이는 문제가 있어, `CalendarImportField`에 물음표 도움말 버튼을 추가해 KLMS/Google 캘린더/기타 캘린더별로 URL을 찾는 방법을 안내한다. KLMS는 과제(VTODO)도 함께 내려주는데 초기 구현은 일정(VEVENT)만 읽고 있어서 과제 항목이 통째로 빠졌었다 — VTODO도 파싱해 가져오도록 고쳤고, 가져오는 범위도 과거/미래 합쳐 200일로 넓혀서 학기 초에 동기화해도 이미 지난 과제나 멀리 있는 기말 일정이 빠지지 않게 했다.

### 5.4 재동기화 — "매번 전부 덮어쓰기"에서 "실제로 바뀐 것만" 반영하도록 재설계

**버그였던 것 — 같은 캘린더를 다시 동기화할 때마다 매번 전부 다시 쓰는 문제.** `(user_id, external_uid)` upsert라 중복 생성은 안 됐지만, 내용이 하나도 안 바뀐 이벤트까지도 매 동기화마다 `title`/`starts_at`/`ends_at`을 무조건 다시 썼다. 더 큰 문제는 사용자가 가져온 일정을 캘린더에서 직접 손댄 뒤(시간 조정 등) 같은 캘린더를 재동기화하면, 그 수동 수정이 원본 값으로 덮여 사라졌다는 것이다 — "같은 일정이면 원래 걸 두고 새 일정만 가져오고 싶다", "제목은 같은데 시간이 바뀐 건 갱신됐으면 좋겠다"는 요청이 여기서 나왔다.

이걸 구분하려면 "지금 `schedule_blocks`에 있는 값"(사용자가 바꿨을 수도 있음)이 아니라 "마지막으로 동기화했을 때 원본이 어떤 값이었는지"를 따로 기억해둬야 비교가 가능하다 — `schedule_blocks`에 `external_title`/`external_starts_at`/`external_ends_at` 스냅샷 컬럼을 추가했다(`0026_calendar_sync_snapshot.sql`). `syncCalendarImport.ts`는 재동기화 때마다 이 스냅샷과 새로 받은 ICS 이벤트를 비교해서(`sameInstant` — `Z`/`+00:00` 같은 표기 차이에 흔들리지 않게 `Date` 값으로 비교), 하나도 안 바뀌었으면 그 행은 아예 건드리지 않고, 바뀌었으면(제목이 바뀌었거나 시작/종료 시각이 바뀌었거나) 그때만 `title`/`starts_at`/`ends_at`과 스냅샷을 함께 갱신한다. 결과적으로 사용자가 직접 수정한 일정은 원본이 실제로 바뀌지 않는 한 재동기화로 덮이지 않고, 원본이 실제로 바뀐 일정만 자동으로 따라간다.

### 5.5 캘린더별 "지금 동기화" 버튼

설정 화면에 여러 캘린더를 등록해두면, 그중 하나만 지금 당장 다시 불러오고 싶을 때도 "전체 동기화"만 가능했다. `CalendarImportField`의 각 캘린더 목록 행에 개별 새로고침 버튼을 추가해서(동기화 중엔 아이콘이 도는 것으로 진행 상태를 표시), URL 기반으로 가져온 캘린더는 그 캘린더만 골라 재동기화할 수 있게 했다.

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

### 6.9 정기 일정 — 과목이 아닌 반복 일정

과외·동아리처럼 매주 정해진 시간에 반복되지만 "과목"은 아닌 일정은 기존 구조에 들어갈 자리가 없었다. `routines`/`routine_meetings` 테이블을 `courses`/`course_meetings`와 같은 패턴으로 만들되, 시험·평가비율·과제 같은 과목 전용 필드는 빼고 이름과 주간 시간만 가진다. `schedule_blocks.routine_id`로 실제 캘린더 일정과 연결되고, 삭제 순서도 과목과 동일하게 안전하게 처리한다 — 정기 일정을 지우면 그 일정이 만든 `schedule_blocks`를 먼저 명시적으로 지운 다음 정기 일정 자체를 지운다(6.1절에서 과목을 지울 때와 같은 이유: `on delete set null`만 믿으면 일정은 안 지워지고 연결만 끊겨 캘린더에 이름 없는 블록이 남는다).

### 6.10 과제 모아보기와 과목 내 중복 감지

**과제 모아보기(`/assignments`).** 과제가 캘린더 곳곳(일별 보라색 카드, 과목 상세, 홈의 "다가오는 과제")에 흩어져 있어서 "지금 남은 과제가 전체적으로 몇 개인지" 한눈에 보는 화면이 없었다. 마감이 지나지 않은 전체 과제를 모아 보여주는 목록과, 과제 하나를 눌렀을 때 제목·마감일·과목을 그 자리에서 고칠 수 있는 상세 화면을 추가했다. 과목 재선택은 `moveAssignmentToCourse`를 그대로 재사용하는데, 이 함수는 과제 하나가 아니라 그 과제에 연결된 `schedule_blocks` 전체(이미 배치된 공부 세션들)를 한 번에 옮긴다 — 과제만 옮기고 캘린더 일정은 옛 과목에 남으면 다시 엇갈리기 때문이다. 지난 과제는 목록에서 제외한다(이미 끝난 일을 계속 보여줄 필요가 없다는 피드백).

**같은 과목·같은 마감일 중복 감지.** 강의계획서로 들어온 과제와 수동으로 추가한 과제가(또는 "시험 대신 과제로 대체"로 만들어진 과제가) 사실 같은 과제를 가리키는데 이름만 다르게 중복으로 남는 경우가 있었다. `assignments.possible_duplicate_of_assignment_id`(자기참조 FK)를 추가하고, `replaceCourseAssignments`가 저장할 때 새로 생기거나 마감일이 바뀐 과제에 대해서만 같은 과목·같은 마감일의 다른 과제가 있는지 확인해 플래그를 단다(`flagAssignmentDuplicates`) — 이미 한 번 확인(병합/무시)된 쌍은 다시 플래그하지 않는다. `AssignmentDuplicateBanner`가 과목 상세와 일별 캘린더 양쪽에 떠서, 둘 중 하나를 지우거나 "중복 아님"으로 넘길 수 있다.

**버그였던 것 — PostgREST 자기참조 FK 임베드가 반대 방향으로 풀리는 문제.** `assignments!possible_duplicate_of_assignment_id(title)` 같은 임베드 문법으로 중복 쌍의 제목을 한 번에 가져오려 했는데, 실제 응답은 "이 행의 FK가 가리키는 대상"이 아니라 "이 행을 가리키는 다른 행들"을 돌려주고 있었다 — 즉 FK가 설정된 쪽과 안 된 쪽의 결과가 서로 뒤바뀌어 나왔다(Playwright로 raw 응답을 직접 로깅해서 확인). 자기참조 FK에서는 PostgREST의 임베드 방향 추론을 믿을 수 없다고 판단해, 임베드 대신 두 번의 쿼리(먼저 FK id만 가져오고, 그 id들로 대상 행을 따로 조회해 클라이언트에서 매핑)로 바꿔서 해결했다 — `loadAssignmentDuplicatePairs`(courses.ts)와 `loadAssignmentsDueOn`(calendarDeadlines.ts) 양쪽에 동일하게 적용했다.

### 6.11 시험 탭과 대체 과제 처리

시험도 과제처럼 한 곳에서 모아보고 싶다는 요청으로 시험 탭(`/exams`)을 추가했다. `loadExamHubEntries`는 과목마다 "지금 챙겨야 할 시험" 하나만 고른다 — 오늘이 중간고사(또는 중간 대체 과제)의 날짜 이전이면 중간고사를, 그 날짜를 지났으면 기말고사를, 둘 다 없으면(이미 다 끝났거나 둘 다 안 잡혀 있으면) 그 과목은 목록에서 아예 뺀다.

**대체 과제는 과제 쪽과 시험 쪽 양쪽에 다 보인다.** "시험 대신 과제로 대체" 체크박스가 만드는 과제(`"중간고사 대체 과제"`/`"기말고사 대체 과제"`, 제목은 `examSubstitute.ts`의 상수로 전역 공용)는 실질적으로 시험이기도 하고 과제이기도 해서, 홈의 "다가오는 과제"와 "다가오는 시험" 카드 양쪽에 다 뜨고, 시험 탭을 누르면 대체 과제 상세(`/assignments/[id]`)로, 실제 시험일이 있는 과목을 누르면 시험 대비 플랜(`/exams/[courseId]/[kind]`)으로 분기한다. 월별 캘린더는 대체 과제의 마감일을 과제(보라색)가 아니라 시험(빨간색)으로 분류하고, 일별 캘린더에서도 그날이 대체 과제 마감일이면 과제 마감 카드가 아니라 시험 카드(빨간색)로 보여준다.

**버그였던 것 — 홈의 "다가오는 시험"이 대체 과제를 놓치던 문제.** `loadUpcomingExam`이 `courses.midterm_date`/`final_date`만 보고 있어서, 시험이 대체 과제로 바뀌어 저 두 컬럼이 null이 되면 홈 화면에서 그 시험(=대체 과제)이 통째로 사라졌다. 과목별로 대체 과제 유무도 함께 조회해서, `course.midterm_date ?? (대체 과제의 마감일)`을 실제 기준 날짜로 쓰도록 고쳤다 — 월별/일별 캘린더의 판정 로직과 같은 기준으로 맞췄다.

### 6.12 시험 대비 플랜 — 미리보기 후 확정하는 배치

시험 탭에서 과목을 누르면 "시험일까지 며칠 / 평가 비중 몇 % / 시험 범위 / 예상 학습 시간"을 보여주고, 시험 범위(텍스트)와 예상 학습 시간(숫자)은 그 화면에서 직접 입력·수정할 수 있다(`courses.midterm_scope`/`midterm_estimated_hours` 등, 강의계획서에도 KLMS에도 없는 값이라 사용자 입력이 유일한 소스다). 입력값이 바뀔 때마다 "하루 O시간씩 N일 분산 학습"을 자동으로 다시 계산해서 보여준다 — 기존 스케줄링 엔진(`placeStudyBlocks`)을 그대로 재사용해서, "{과목명} {중간/기말고사} 대비"라는 가상 과제 하나(마감일=시험일, 예상시간=입력한 시간)를 넣고 돌린 결과를 그대로 session별 미리보기로 보여준다(`previewExamPlan`) — 새로운 분산 로직을 또 만들지 않고 기존 엔진의 입력만 바꿔서 재사용했다.

이 미리보기는 "시간표에 배치하기"를 누르기 전까지는 DB에 아무것도 쓰지 않는다. 눌러야만 `confirmExamPlan`이 같은 계산을 다시 돌려 `schedule_blocks`에 실제로 저장한다 — 퀵애드(4.1절)와 자동배치 화면(7.6절)에서 이미 쓰던 "미리보기와 확정을 분리"하는 패턴을 그대로 따른 것이다.

### 6.13 수업 후 체크인 끄기 — 반복되는 질문을 억제

"수업 끝났는데 새 과제 있었나요?" 체크인 카드(`QuickCheckInCard`)가 "없었어요"로 닫혔는데도 화면을 나갔다 들어오면 같은 수업 회차에 대해 다시 떴다. `class_checkin_dismissals`에 `(user_id, course_id, class_ends_at)` 단위로 닫은 기록을 남겨서 같은 회차는 다시 안 묻게 했고, 그 과목의 과제가 이미 캘린더 동기화(`assignments.created_from_calendar_import_id`)로 자동 채워지고 있으면 — 어차피 동기화가 알려줄 거라 — 체크인 카드 자체를 그 과목에는 띄우지 않는다.

### 6.14 캘린더 가져오기와 기존 과제의 충돌 — 중복 표시와 과목 코드 매핑

**가져온 일정 ↔ 기존 과제 중복 표시.** 캘린더 동기화(KLMS 등)로 들어온 일정이 이미 수동으로 등록해둔 과제와 같은 걸 가리킬 수도 있다(표기만 다른 경우, 예: "과제3" vs "Homework #3"). 자동으로 합치면 서로 다른 두 과제를 잘못 지울 위험이 있어서, `schedule_blocks.possible_duplicate_of_assignment_id`로 "혹시 같은 거예요?"라고 표시만 해두고 병합 여부는 사용자가 직접 확인하게 했다 — 6.10절의 같은 과목·같은 마감일 중복 감지와 판단 방식은 유사하지만, 대상이 assignments 자기참조가 아니라 schedule_blocks → assignments라 별도 컬럼으로 뒀다.

**과목 코드 매핑.** KLMS 같은 일부 캘린더는 이벤트마다 과목 코드(`CATEGORIES`, 예: `"EE.20001_2026_3"`)를 함께 내려준다. 사람이 지은 과목 이름과 기계적으로 100% 맞힐 수는 없지만, 사용자가 한 번 "이 코드 = 이 과목"이라고 지정해두면(`calendar_import_course_mappings`) 다음 동기화부터는 그 코드가 붙은 일정이 자동으로 해당 과목으로 분류된다.

## 7. UI/UX 정비

### 7.1 디자인 토큰 정리

팀이 만든 `ui_designs/UI DESIGN.md`(색상·spacing·radius·타이포그래피 토큰 정의)를 기준으로 핵심 토큰 3가지를 앱 전체에 적용했다: 주요 색상을 Tailwind 기본 `sky-500`(`#0ea5e9`)에서 디자인 시스템이 정의한 `#4EA7E8`로, 카드 모서리를 `rounded-2xl`(16px)에서 `rounded-xl`(12px)로, 화면 좌우 여백을 24px에서 16px로 통일했다. Tailwind v4가 색상표 전체를 CSS 변수로 노출하는 걸 이용해 `globals.css`에서 `--color-sky-500`만 재정의하는 식으로 처리해서, 버튼·아이콘·뱃지 등 개별 컴포넌트를 일일이 고칠 필요가 없었다. 다크모드는 같은 변수를 `color-mix()`로 어둡게 파생한다(사용자 피드백 — 다크모드 색이 라이트모드 값 그대로라 너무 쨍했음).

### 7.2 로딩 상태 통일

화면마다 제각각이던 "불러오는 중..." 텍스트를 로고 색과 통일된 스피너(`Spinner` 컴포넌트 — 가운데 달력 아이콘 + 도는 하늘색 고리)로 바꿨다. 데이터가 부분적으로 준비될 때마다 화면 일부가 하나씩 나타나던 것도(예: 헤더는 뜨는데 목록은 "불러오는 중") 페이지 전체를 게이팅해서 한 번에 완성된 화면만 보여주도록 정리했고, 탭 전환 시 새 화면이 뜨기 전 빈 화면이 잠깐 보이던 것도 `(main)/loading.tsx`(Next.js 라우트 세그먼트 로딩 UI)로 메웠다.

### 7.3 PWA 앱 바로가기 (홈 화면 위젯 대체)

"홈 화면 위젯" 요청에 대한 v0. 웹앱은 OS 수준 권한이 없어 다른 앱처럼 실시간 갱신되는 진짜 위젯을 만들 수 없다(네이티브 앱 전환이 필요한 영역이라 이번 범위 밖). 대신 `manifest.ts`에 `shortcuts`(오늘 일정/빠른 입력/집중 시작)를 추가해, 홈 화면에 설치한 아이콘을 길게 눌렀을 때 뜨는 바로가기 메뉴로 가장 비슷하게 흉내냈다(Android/데스크톱 크롬만 지원, iOS Safari는 미지원).

### 7.4 연필→체크 편집 — "체크를 안 눌러서 저장이 안 됨"을 시각적으로 막기

과목명·과제 마감일처럼 연필→체크 두 단계로 편집하는 필드(`EditableField`, `DateEditableField`)는, 체크 버튼이 눈에 잘 안 띄어서 값을 고쳐놓고도 체크를 안 눌러 저장이 안 되는 경우가 있었다(사용자 피드백). 편집 중인 입력창 글자색을 저장 전에는 흐리게, 체크를 눌러 저장되면 진하게 바꿔서 "흐리다 = 아직 저장 안 됐다"가 바로 보이게 했다. 6.6절의 과제 이름/마감일 편집도 원래는 체크 없이 바로 저장되는 alwaysEditing 방식이었는데, "수정 버튼이 안 보인다"는 피드백을 받고 이 필드들도 연필→체크 방식으로 되돌려서 같은 흐림 효과를 적용받게 했다 — 목록형 필드(수업 시간·평가 비율·과제, 6.1절)처럼 "새 항목이 통째로 날아가는" 위험이 없는 단일 필드는 이 방식이 더 안전하다.

### 7.5 주별 캘린더 — 글자 대신 과목별 색상, 그리고 화면 간 색상 통일

주별 캘린더(`WeekGrid`)는 칸이 좁아서 제목 텍스트를 넣으면 다 잘려서 뭘 봐야 할지 알 수 없었다. 먼저 "이 칸이 어느 과목인지"만 색으로 구분되게 글자를 빼고 색이 있는 막대만 남겼다(마감일 같은 추가 정보는 이 단계에서는 보류 — 과목 구분이 먼저라는 피드백). 그다음 "무슨 색이 무슨 과목인지"를 작게 알 수 있도록 그리드 아래에 범례(점 + 과목명)를 추가했다.

색상은 처음엔 과목 id를 해시해서 정했는데, 그러면 학기 탭의 과목 카드 색과 주별 캘린더의 색이 서로 안 맞았다("이 색깔 그대로 맞아? 더 안 뜨는 것 같아"). `courseColors.ts`의 `buildCourseColorIndexMap`이 과목 생성 순서(학기 탭이 카드 색을 정할 때 쓰는 것과 같은 순서)를 기준으로 과목마다 색상 인덱스를 고정해서, 홈 화면이 이 맵을 만들어 `WeekGrid`에 넘겨주고, 두 화면이 항상 같은 과목에 같은 색을 쓰게 맞췄다.

### 7.6 자동 배치 결과 화면 — 미리보기와 확정을 분리

**버그였던 것(데이터 손실 위험) — 자동 배치 결과 화면에 "들어가기만 해도" 이미 저장되던 문제.** `/semester/schedule-preview`는 화면에 들어가는 순간 `/api/schedule/generate`를 호출했고, 이 API는 호출되면 무조건 `saveScheduleBlocks`로 DB에 저장했다. 즉 결과를 "확인"만 하려고 들어가도 이미 배치가 확정된 상태라, 뒤로 가거나 "직접 배치"를 선택해도 되돌릴 방법이 없었다. API에 `dryRun` 플래그를 추가해 저장 없이 계산 결과만 돌려줄 수 있게 하고, 화면 진입 시에는 항상 `dryRun: true`로 호출해서 결과만 미리 보여주도록 바꿨다. "이대로 시작하기"를 눌러야 그 결과를 `saveScheduleBlocks`로 실제 저장하고, 뒤로가기(홈으로)와 "직접 배치"(캘린더로 이동해 수동 배치) 버튼도 추가해서 미리보기 단계에서 빠져나갈 길을 만들었다. Playwright로 미리보기 단계에서는 DB에 행이 0개, "직접 배치"를 선택해도 0개, "이대로 시작하기"를 눌렀을 때만 행이 생기는 것까지 확인했다.

퀵애드(`/ai`) 쪽의 "자동 배치 결과" 화면은 이 수정과 별개의 화면이라(사용자가 처음에는 같은 화면으로 착각했지만 화면 하단 문구 형식이 달라 구분됨) 따로 손봤다 — 뒤로가기 버튼을 추가하고, "수행 방식"에 "배치 안 함" 옵션을 추가했다(7.7절).

### 7.7 빠른 입력(퀵애드) — 결과 수정, 배치 보류, 과목 자동 매칭 개선

음성/사진으로 인식된 결과(`ParsedFieldsCard`)를 그대로 등록하거나 전부 취소하는 것만 가능했는데, 일부만 잘못 인식됐을 때 처음부터 다시 말하거나 다시 찍어야 했다. "수정" 버튼을 추가해 인식된 값을 그대로 들고 수동 입력 화면(`ManualInputPanel`)으로 넘어가 고칠 수 있게 했다 — 같은 컴포넌트를 깨끗한 입력(신규)과 수정(기존 값 채움) 양쪽에 재사용한다.

"수행 방식"에 "배치 안 함"을 추가해, 과제(필요하면 `assignments` 행)만 등록하고 공부 시간은 전혀 자동으로 잡지 않는 선택을 할 수 있게 했다(나중에 사용자가 직접 시간을 잡고 싶을 때). `confirmQuickTask`는 `skipPlacement`가 true면 과제를 만든 뒤 바로 반환하고, 배치 계산 자체를 돌리지 않는다.

**버그였던 것 — 음성으로 인식된 과목명과 실제 과목이 공백 차이로 안 맞던 문제.** 음성 인식이 "신호및시스템"을 "신호 및 시스템"처럼 띄어 쓰는 경우가 있는데, 과목명 일치 로직이 공백까지 그대로 비교해서 명백히 같은 과목인데도 자동으로 선택이 안 됐다. 양쪽 문자열에서 공백을 모두 제거하고 비교하도록(`normalizeForMatch`) 고쳤다.

### 7.8 로고 클릭 → 홈으로

하단 탭(홈/친구/학기/리포트) 상단의 Snoti 로고가 그냥 이미지였어서 누를 수 없었다. `Logo` 컴포넌트를 `/home`으로 가는 링크로 감싸, 어느 탭에 있든 로고를 누르면 홈으로 돌아올 수 있게 했다.

### 7.9 자리만 채워뒀던 가짜 데이터/문구 정리

이전 라운드에서 화면을 빨리 만들어보기 위해 넣어뒀던 임시 예시 값들을 점검해서 비웠다 — 퀵애드 수동 입력의 "과목/할 일" 예시 문구를 실제로 있을 법한 "Homework 1"로 바꿨고, 과목명·설명 자리에 남아있던 "심리학"류의 임시 값들을 확인해 비어있는 기본값으로 되돌렸다. 예전에 만들다 중단한 `/exam/plan`, `/exam/steps` 화면은 어디서도 링크되지 않는 고아 상태였고 뒤에 연결된 백엔드도 없는 프런트엔드 전용 시안이었음을 확인했다 — 이번에 만든 6.11~6.12절의 시험 탭이 같은 아이디어를 실제 데이터와 연결해 새로 구현한 것이라, 이 옛 화면들은 코드에는 남아있지만 쓰이지 않는다.

---

## 8. 입력·재조정·리마인드 고도화 (2026-10, 중간 발표 피드백 반영)

중간 발표에서 받은 피드백은 "**입력과 재조정이 포인트**"로 요약된다 — 입력이 편리해야 하고, 일정 재배치를 사후뿐 아니라 사전에도 할 수 있어야 하며("나 내일 약속 생겼는데 일정 재배치해줘"), 계획대로 안 됐을 때 다시 짜줘야 하고, 리마인드는 어떤 근거로 어떻게 조절하는지(사용자 승인 형태인지)가 보여야 한다. 이 장은 그 피드백에 맞춰 바꾼 것들이다. 공통 원칙은 **모든 재배치는 확인 화면을 거쳐 사용자가 확정한다** — 앱이 몰래 일정을 바꾸지 않는다.

### 8.1 음성 입력 — 녹음을 AI가 직접 분석

브라우저 내장 음성 인식(Web Speech API)은 전공 과목명을 자주 틀렸다("신호및시스템" → "시노 시스템"). 받아쓰기가 틀리면 그 뒤의 과목 매칭도 같이 틀린다. 이제 `MediaRecorder`로 녹음한 파일을 그대로 `/api/quickadd/analyze`에 보내고, Gemini가 받아쓰기와 할 일 추출을 한 번에 한다(`responseSchema`에 `transcript` 필드 추가). 시스템 프롬프트에 **사용자가 등록한 과목 목록**을 넣어 "발음이 비슷하거나 줄임말이면 목록의 정확한 이름으로 적으라"고 시켜서, "신시"도 "신호및시스템"으로 맞춘다.

- **누르는 동안 녹음**: 시작·정지를 따로 누르지 않고 버튼을 누르고 있는 동안만 녹음한다(pointer 이벤트 + `setPointerCapture`). 0.6초보다 짧으면 안내만 하고, 최대 30초에서 자동으로 끊는다. `AnalyserNode`로 소리 크기를 재서 말이 한 번도 없었으면 AI를 부르지 않고 알려준다.
- **AI 재시도**: 무료 요금제 한도(분당 5회)·일시 과부하로 429/503이 나면 1.5초 뒤 한 번 다시 시도하고, 그래도 안 되면 "AI가 잠깐 바빠요" 안내로 바꾼다.
- **약속 문장 규칙**: "약속 생겼어", "일정 생겼는데 재배치해줘"는 `appointment`로 분류하고, `dueAt`=약속 시작 시각, `estimatedMinutes`=약속 길이("6시부터 9시까지"면 180)로 뽑는다. 시각을 말하지 않으면 23:59(시각 모름 표시), "저녁"처럼 막연하면 18:00 같은 기본 시각을 쓴다.

### 8.2 약속 사전 재배치

예전 재배치는 캘린더 일 보기에서 겹친 걸 발견한 **뒤에** 공부 블록을 하나씩 고치는 방식이었다. 이제 빠른 입력에서 약속을 확정하기 전에 `previewAppointmentRebalance`가 그 시간과 겹치는 공부를 찾고(`findDisplacedStudyBlocks` — 공부(`tone='study'`)이면서 아직 안 했고(`scheduled`) 사용자가 고정하지 않았으며(`is_locked=false`) 앞으로 시작하는 것만), 8.3절의 계산으로 새 자리를 정해 "공부 일정 미리 옮기기" 화면에 원래 시간(줄 그어짐) → 새 시간과 배치 이유를 보여준다. 사용자는 [약속 추가하고 공부 옮기기] 또는 [약속만 추가]를 고른다. 겹치는 공부가 없으면 확인 화면 없이 바로 저장한다.

- **하루 비우기**: 날짜만 알고 시각을 모르면 그날 0시~24시를 통째로 약속으로 막고 그날 공부를 전부 옮긴다(`allDayRange`).
- **날짜 되묻기**(`AppointmentWhenCard`): 날짜·시각을 말하지 않은 약속이면 결과 카드 아래에서 [오늘][내일][모레][날짜 고르기]와 시각 입력으로 되묻는다. 날짜를 고르기 전에는 공부용 버튼("자동 배치")을 숨겨서, 약속이 공부처럼 아무 빈 시간에나 들어가는 걸 막는다.

### 8.3 공통 재배치 계산 — `planStudyBlockMoves`

공부 일정 여러 개를 한꺼번에 옮기는 상황이 늘어서 계산을 하나로 모았다(`src/lib/scheduling/appointmentRebalance.ts`, 순수 함수).

- 옮길 블록을 뺀 나머지 일정 전부(+약속 같은 추가로 막을 시간)를 고정 일정으로 두고 `placeStudyBlocks`를 한 번에 돌린다 — 옮기는 공부끼리도 같은 자리를 차지하지 않는다.
- 과제에 연결된 공부는 그 과제의 마감 시각(`due_date`+`due_time`)을 `deadlineAt`으로 넘겨 **마감 전으로만** 옮긴다. 마감이 이미 지났으면 옮기지 않고 따로 알려준다(`expiredBlockIds`). 과제 연결이 없으면 원래 날짜(지났으면 오늘)에서 3일 안에서 찾는다.
- 한 덩어리였던 공부는 옮겨도 한 덩어리로 둔다(`sessionMinutes`=원래 길이). 일부만 들어가면 남은 시간이 사라지므로, 다 넣을 수 있을 때만 옮기고 아니면 그대로 둔다(`stuckBlockIds`).

같은 계산을 쓰지만 저장 방식은 상황에 따라 다르다:

| 상황 | 트리거 | 저장 방식 |
|---|---|---|
| 약속 사전 재배치 (8.2절) | 빠른 입력에서 약속 확정 전 | **제자리 이동** — 원래 행의 시간만 바꿔 과제 연결·시험 표시 유지 |
| 못 한 공부 다시 배치 | 지난 7일 안에 시간이 지났는데 아무 기록도 없는 공부가 있으면 홈 카드 → `/home/missed` | **새로 만들기** — 원래 행은 `incomplete`로 남긴다(실행률·리포트 기록). "그냥 두기"는 미완료 표시만 |
| 과제 마감 앞당김 (8.4절) | 과제 상세에서 마감 저장 후 확인 | 제자리 이동 |
| 일정 겹침 | 캘린더 "일정이 겹쳐요" 배너 | 제자리 이동(`confirmConflictRebalance`) |
| 집중 모드 미완료 | 집중 모드 "미완료" | 새로 만들기 — 원래 행은 미완료 기록 |

**버그였던 것 — 겹침 재배치가 공부를 두 번 잡던 문제.** 겹침 재배치가 미완료 재배치와 같은 저장 함수를 써서, 새 시간에 블록을 추가만 하고 겹친 원래 블록은 그대로 남겼다. 같은 공부가 두 번 보이고 겹침 배너도 다시 떴다. 겹친 공부는 아직 안 한 공부라 기록으로 남길 이유가 없으므로 제자리 이동으로 바꿨고, 직접 시간을 고르는 경우도 같다. 미완료 재배치로 새로 만든 블록에 `assignment_id`·`exam_kind`가 빠지던 것도 같이 고쳤다.

### 8.4 과제 단위 보완 — 과제와 공부 일정을 구분해서

과제(`assignments`, 마감이 있는 할 일)와 공부 일정(`schedule_blocks`, 그 과제를 하려고 잡은 시간 칸)이 따로 움직이면서 생기던 빈틈을 메웠다.

- **공부 시간 잡기**(`/assignments/[id]/place`): 공부 시간은 과제를 처음 등록할 때만 배치할 수 있어서, "배치 안 함"으로 등록했거나 강의계획서에서 들어온 과제는 시간을 잡을 방법이 없었다(빠른 입력으로 다시 넣으면 과제가 하나 더 생겼다). 과제 상세에서 걸리는 시간(30분~3시간)을 고르고 자동 배치 또는 주간 시간표에서 직접 고르기로 기존 과제에 연결해 저장한다.
- **완료 시 남은 일정 정리**: 과제를 완료로 표시하면 그 과제의 아직 안 한 앞으로의 공부 일정을 지울지 묻는다. 남겨두면 끝낸 과제의 공부 시간에 집중 시작 알림이 와서 "무시"로 잘못 세지고 실행률도 낮아진다. 이미 한 공부는 기록이라 남긴다.
- **마감 앞당김**: 마감을 고쳐 저장했을 때 새 마감보다 늦게 끝나는 공부가 있으면 "마감 전으로 옮길까요?"라고 묻고 8.3절 계산으로 옮긴다.
- **마지막 공부 후 확인**: 집중 모드 완료 화면에서, 방금 끝낸 게 그 과제의 마지막 공부 일정이고 과제가 아직 미완료면 "과제도 끝났나요? [과제 완료] [시간 더 필요해요]"를 띄운다. 과제가 예상보다 오래 걸린 경우 바로 공부 시간 잡기로 이어진다.
- **아침 요약에 미배치 과제**: 3일 안에 마감인데 공부 일정이 하나도 없는 과제 수를 아침 요약에 덧붙인다(8.6절).

### 8.5 하루 학습량과 학습 강도

하루 최대 학습 시간(`preferred_daily_max_minutes`)은 설정에서 입력할 수 있었지만 실제로는 학기 전체 배치와 시험 플랜만 이 값을 쓰고, 빠른 입력·재배치·공부 시간 잡기는 180분 고정이었다. `dailyMaxMinutesOf(profile)`(`profile.ts`) 하나로 모든 배치가 사용자 값을 쓰게 했다(미입력 시 180분). 기획안 5-c의 **학습 강도 상/중/하**는 이 값의 프리셋 버튼으로 구현했다 — 하 90분 / 중 180분 / 상 270분(처음엔 300분 — 고도로 집중하는 공부가 하루 약 4시간이 한계라는 해석(Ericsson 외, 1993)보다 길어서 낮췄다). 숫자를 치는 대신 버튼 한 번으로 고르고, 직접 입력도 그대로 된다(`PreferredWindowsField`, 설정·학기 설정 공용).

### 8.6 리마인드 — 집중 시작 알림과 알림 피로도

기획안 9-f의 "일정 시작 알림"과 "집중 모드 진입 알림"은 둘 다 "공부할 시간이에요 → 집중 모드로"라는 같은 역할이라 **집중 시작 알림** 하나로 합쳤다. 공부마다 보내면 너무 많아서, 흐름이 끊긴 뒤 다시 시작해야 할 때만 보낸다(`src/lib/notifications/focusStart.ts`):

- 그날 **첫 공부**, 또는 앞 공부가 끝나고 **2시간 넘게 쉰 뒤**의 공부, 시작 5~10분 전
- 이미 시작했거나 끝낸 공부, **수면 시간** 안의 공부는 건너뜀, **하루 개수는 사용자가 1·2·3개 중 선택(기본 2개)**
- **단계적으로 줄이기**(`effectiveFocusStartDailyLimit`): 연속으로 무시할 때마다 하루 1개씩 줄고(최소 1개), 5번 연속 무시하면 꺼진다. 한 번이라도 반응하면 고른 개수로 돌아간다. 최근 판단 기록으로 그때그때 계산해서 따로 저장하지 않는다. 줄어든 상태면 설정 화면에 "지금은 하루 N개만 보내요"를 보여준다(마이그레이션 0042 `profiles.focus_start_daily_limit`)
- 푸시를 켠 기기가 없는 사용자에게는 아예 만들지 않는다(받지도 않은 알림을 "무시"로 세지 않게)
- 알림을 누르면 그 공부의 집중 모드가 바로 열린다(`notificationUrl` → 서비스워커가 열린 창을 그 주소로 이동)

Vercel 무료 플랜 크론은 하루 1번만 돌 수 있어서, 5분마다 확인하는 일은 Supabase `pg_cron` + `pg_net`이 `/api/reminders/focus-start`를 부르게 했다(`CRON_SECRET` 헤더). 한 번 돌 때마다 ① 시작 후 30분이 지난 알림을 판단하고 ② 판단 결과 최근 3개가 모두 무시면 집중 시작 알림을 끄고 ③ 곧 시작하는 공부에 알림을 만든다.

**무시 판단**(`evaluateFocusStartAlert`): 알림을 누르지 않았고, 시작 후 30분 안에 그 공부의 집중 모드도 열지 않았으면(알림을 안 누르고 앱에서 직접 열어도 반응으로 친다 — 집중 모드 진입 시 `acted_at` 기록) 무시. 그 공부를 지웠거나 다른 시간으로 옮겼으면 판단에서 뺀다(`void`). 5번 연속 무시하면 `notify_focus_start=false`, `focus_start_auto_off_at`을 기록하고 설정 화면에 "5번 연속 놓쳐서 잠시 껐어요"를 보여준다. 처음엔 3번이었지만, 반응 확률별로 2주를 시뮬레이션해 보니 3번이면 60% 반응하는 사용자도 63%가 꺼져서 5번으로 바꿨다(5번이면 반응 20%인 사용자는 91% 꺼지고 60%인 사용자는 11%만 꺼진다). **다시 켜는 건 사용자가 결정**하며, 다시 켜면 그 시각(`focus_start_enabled_at`) 이후 알림부터 다시 센다.

알림 수를 늘리지 않으려고 나머지는 기존 알림에 합쳤다:

| 알림 | 시각 | 보내는 조건 |
|---|---|---|
| 아침 요약 (`today_summary`) | 매일 8시 | 오늘 시험·과제·수업 + **내일 마감 과제** + **공부 시간 안 잡힌 과제**(마감 알림을 따로 보내지 않고 여기에 합침) + 전날 21시 이후 친구 알림 수 |
| 집중 시작 (`focus_start`) | 공부 시작 5~10분 전 | 위 규칙, 하루 1~3개(기본 2개, 무시하면 줄어듦) |
| 저녁 리마인더 (`daily_reminder`) | 매일 21시 | 그날 아무것도 안 했을 때만. 어제까지 스트릭이 있으면 "🔥 N일째 이어가는 중! 오늘 하나만 하면 유지돼요"(기획안의 스트릭 유지 알림) + 그날 8시 이후 친구 알림 수(공부는 했어도 친구 소식이 있으면 그것만 담아 보냄) |
| 친구 요청·수락 | 바로 푸시하지 않음 | 알림함에는 바로 쌓이고, 푸시는 아침·저녁 알림에 "👋 친구 알림 N개"로 묶음(`friendDigest.ts`, 읽은 건 빼고 셈) |

결과적으로 기본 설정에서 푸시는 **하루 최대 4개**(정해진 시간 2개 + 집중 시작 최대 2개)다. 근거는 다음과 같다 — 사람들은 이미 하루 약 63.5개의 알림을 받고(Pielot et al., 2014), 알림을 하루 3번(9·15·21시) 묶어 받은 그룹이 즉시·매시간 받은 그룹보다 집중·생산성·기분이 좋았으며 아예 안 받은 그룹은 불안·FoMO가 커졌다(Fitz et al., 2019). 그래서 급하지 않은 친구 알림은 정해진 시각에 묶고, 집중 시작 알림만 일을 시작하는 경계 시점에 보낸다(하던 일 도중보다 새 일 시작 전이 덜 방해된다 — Mehrotra et al., 2016; Iqbal & Bailey, 2010). 알림 효과는 작고 익숙해지면 약해져서(Bidargaddi et al., 2018; Bell et al., 2023) 무시하면 스스로 줄어들게 했다. 정확한 숫자(최대 2개, 5번 무시)는 논문이 정해 준 값이 아니라 이 방향에 맞춘 설계 선택이며, 파일럿의 `focus_start_alerts` 기록으로 다시 본다. 설정의 "알림 받기" 아래에 **종류별 스위치 4개**(집중 시작 / 아침 요약·마감 / 저녁 스트릭 / 친구)를 두고, 웹훅이 푸시를 보내기 전에 그 종류가 꺼져 있으면 건너뛴다(인앱 알림함에는 남는다).

### 8.6.1 리포트 — 다섯 가지 질문과 하나의 계산

리포트는 화면마다 기준이 달랐다(완료율은 개수 기준, "집중시간"에는 앱 없이 완료한 시간이 섞임, "가장 집중이 잘 된 시간대"는 AI가 많이 배치한 시간대일 수 있음). 그래서 리포트가 답할 질문을 먼저 정하고, 계산을 `src/lib/report/studyStats.ts` 하나로 모았다. 파일럿 지표(`computeMeasurementMetrics`)도 같은 함수를 써서 사용자가 보는 숫자와 분석 숫자가 같다.

| 질문 | 지표 | 정의 | 근거 |
|---|---|---|---|
| 얼마나 했나 | 공부 시간 | 실제 분의 합. 집중 모드와 직접 완료를 나눠 표시 | 간접(Harkin 외, 2016) |
| 계획대로 했나 | 계획 실행 | Σ min(실제, 예정) ÷ Σ 기록된 예정. 즉석 기록 제외, 미기록은 따로 | Harkin 외, 2016 (진행 확인 → 목표 달성, d = 0.40) |
| 깨졌을 때 회복했나 | 틀어진 계획 회복 | 다시 배치 → 해냄 / 남음 / 못 함 | 직접 근거 없음 — 서비스 핵심이라 넣음. 문구 톤만 Wohl 외(2010) 참고 |
| 어떤 과목이 밀리나 | 과목별 실행 | 과목별 실행 비율. 계획 60분 이상이고 80% 미만인 과목 중 가장 낮은 곳 | 간접(Kluger & DeNisi, 1996: 과제 중심 피드백) |
| 나한테 맞는 방식은 | 시간대·예상 시간 | 아침·오후·저녁·밤의 **실행 비율**. 공부 5개 이상인 구간만 비교 | 간접(Li 외, 2010; Matcha 외, 2020). 구간과 "5개"는 설계 값 |

- **화면**: `/report`가 이번 주 리포트(월~일, 지난주 같은 시점과 비교)이고, 바로 아래에서 학기 리포트로 들어간다. 학습 패턴은 시간대별 실행 비율로 바꿨다.
- **문구 원칙**: 사람이 아니라 과제에 대해 말하고, 점수·등급·빨간 경고를 쓰지 않으며, 못 한 것보다 회복을 먼저 말한다(`buildReportSummary`).
- **다음 행동**: 돌아보기가 행동으로 이어지게 가장 밀린 과목의 가까운 과제로 "공부 시간 잡기", 실행 비율이 좋은 시간대를 "선호 시간대에 추가"(사용자가 눌러야 반영).
- **재조정 표시(마이그레이션 0044)**: 재조정으로 온 공부에 `rebalanced_at`, 새 공부로 대체된 원래 공부에 `replaced_by_rebalance`를 남긴다. 대체된 공부는 실제로 한 만큼만 계획으로 세어 예정 시간이 이중으로 세어지지 않는다. 표시는 측정용이라 실패해도 재배치는 그대로 진행된다.
- **주의**: 학습 대시보드가 학습을 돕는다는 근거는 아직 약하다(Matcha 외, 2020). 그래서 효과를 단정하지 않고 사후 인터뷰에서 리포트를 봤는지, 행동이 바뀌었는지 묻는다.

### 8.7 개인정보 동의와 오류 자동 기록

파일럿 참가자가 오류를 말해주지 않아도 문제를 빨리 찾기 위해, 참가자 화면에서 난 오류를 자동으로 `client_errors`에 남긴다 — 음성 분석 실패(`voice`), 마이크 사용 불가(`voice-mic`), 사진 분석 실패(`photo`), 홈 로딩 실패(`home`), 화면이 깨지는 오류(`page`, `src/app/(main)/error.tsx`가 흰 화면 대신 "다시 시도/홈으로"를 보여주며 기록), 그 밖의 예상 못 한 오류(`window`/`promise`, `ErrorReporter`).

- 남기는 것: 어디서, 오류 문장, 화면 경로, 시각, "iPhone Safari" 수준의 기기 종류. 녹음·사진·입력 내용은 남기지 않는다.
- 오류 문장 속 이메일은 `[이메일]`로 가리고 300자로 자르며, 쿼리 문자열은 뺀다. 같은 오류는 30초에 한 번, 화면을 연 동안 최대 20건까지만 보낸다.
- RLS가 insert만 허용해서 참가자는 쓰기만 하고 읽을 수 없다. 팀은 `/admin/errors`(지표·피드백과 같은 팀 비밀번호)에서 같은 오류끼리 묶어 **겪은 사람 수 순**으로 보고, 파일럿이 끝나면 전부 지운다.

오류 기록을 수집 항목에 넣은 **개인정보 수집·이용 동의**를 회원가입 필수 체크박스로 받는다(`src/lib/consent.ts`, 수집 항목·목적·Google Gemini/Supabase/Vercel로의 전송·보관 기간·거부권). 동의 기록은 버전과 함께 `user_metadata.privacy_consent`에 저장하고, 회원가입 화면을 거치지 않는 Google 로그인 사용자와 기존 사용자는 `proxy.ts`가 `/consent`로 한 번 보낸다. 문구를 크게 바꾸면 `CONSENT_VERSION`을 올려 다시 동의를 받는다. 동의서 문구는 법률 검토를 거치지 않은 초안이다.

### 8.8 계정 — 비밀번호 찾기, 인증 메일, 첫 사용 안내

- **비밀번호 찾기**(`/forgot-password`) → 메일 링크 → `/reset-password`에서 새 비밀번호. **인증 메일 다시 보내기**는 60초 대기(Supabase 기본 한도). 로그인 실패 시 "계정이 없으면 회원가입할까요?" 창과, 인증 안 된 계정이면 재발송 버튼을 보여준다.
- **버그였던 것 — 메일 링크가 첫 화면으로 떨어지던 문제.** 메일 링크의 돌아올 주소가 Supabase의 허용 목록(Redirect URLs)에 없으면 Site URL인 `/?code=...`로 떨어져 튜토리얼로 넘어가 버렸다. `proxy.ts`가 `code`를 들고 온 첫 화면 요청을 `/auth/callback`으로 넘기고, 어떤 메일(가입 확인/비밀번호 재설정)이었는지는 메일을 보낼 때 남긴 쿠키(`snoti-auth-flow`)로 구분해 알맞은 화면으로 보낸다.
- **첫 사용 안내 카드**: 학기·과목이 없으면 홈 맨 위에 "학기 기간 정하기 → 강의계획서 올리기 → 수면 시간(선택)" 순서를 보여준다.

---

## 9. API 엔드포인트

| 엔드포인트 | 메서드 | 역할 |
|---|---|---|
| `/api/syllabus/analyze` | POST | 강의계획서 PDF/사진 분석. `groupSizes`로 업로드된 파일들을 과목 단위 그룹으로 나눠 그룹마다 하나의 결과로 합쳐 추출한다(6.8절) |
| `/api/quickadd/analyze` | POST | 빠른 입력(텍스트/사진/녹음) 분석. 사진은 `images` 배열로 여러 장을 한 번에 받아 "같은 할 일의 여러 장"으로 합쳐 인식한다(6.8절). 녹음은 `audio`로 받아 받아쓴 문장(`transcript`)과 함께 분석한다(8.1절) |
| `/api/schedule/generate` | POST | 스케줄링 엔진 호출 — 최초 배치. `dryRun: true`면 계산 결과만 돌려주고 DB에는 저장하지 않는다(7.6절) |
| `/api/checkins` | POST | 오늘의 컨디션 체크인 저장 |
| `/api/calendar/export.ics` | GET | 현재 일정을 표준 캘린더 파일로 내보내기 (사용자가 버튼을 눌렀을 때만 호출되는 옵트인 방식) |
| `/api/calendar/import` | POST | ICS 파일/URL을 개인 일정으로 가져오기 (마찬가지로 옵트인, 수동 동기화) |
| `/api/push/subscribe`, `/api/push/unsubscribe` | POST | 웹 푸시 구독 등록/해제 |
| `/api/notifications/webhook` | POST | Supabase Database Webhook 전용 — 사용자가 직접 호출하지 않음, 실제 푸시 발송 트리거 |
| `/api/reminders/daily-focus` | GET/POST | 저녁 리마인더 생성 (Vercel Cron, 매일 21시 KST) |
| `/api/reminders/daily-summary` | GET/POST | 아침 요약 생성 (Vercel Cron, 매일 8시 KST) |
| `/api/reminders/focus-start` | GET/POST | 집중 시작 알림 판단·발송 (Supabase pg_cron, 5분마다) — `CRON_SECRET` 필요 |
| `/api/admin/feedback` | POST/PATCH | 피드백 백오피스 — 팀 비밀번호(`ADMIN_FEEDBACK_PASSWORD`) 필요 |
| `/api/admin/metrics` | POST | 파일럿 지표 집계 — 같은 팀 비밀번호, `since`(가입일 필터) 선택 |
| `/api/admin/errors` | POST | 참가자 오류 기록 모아보기(같은 오류끼리 묶어 겪은 사람 수 순) / `action: "clear"`로 전부 삭제 — 같은 팀 비밀번호 |

---

## 10. 구현 현황

| 영역 | 상태 | 비고 |
|---|---|---|
| 회원가입/로그인, 학기 설정, 강의계획서 업로드·추출 | 완료 | 익명 계정 → 이메일 계정 승격 방식 |
| 빠른 입력(음성/사진/텍스트), AI 일정 배치, 배치 확인 | 완료 | 마감일·평가비율·빈 시간 기준 규칙 기반 배치 |
| 홈 대시보드, 집중 모드, 완료 피드백, 미완료 재구성, 스트릭 | 완료 | |
| 친구 기능(요청/수락, 스트릭·집중 상태 조회, 응원) | 완료 | |
| 선호 학습시간대·컨디션 체크인 반영 (4.1절) | 완료 | `placeStudyBlocks`가 실제로 소비 |
| AI 작업 요약(배치 근거 수치화), 문구 개편 | 완료 | |
| 완료 기록 기반 개인화 보정 (4.7절) | 완료 | 자동 배치·빠른 입력(기본값일 때)에 반영, 0.7~1.5배 제한 |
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
| KLMS VTODO(과제) 가져오기, 가져오는 범위 200일로 확대 (5.3절) | 완료 | |
| 캘린더 재동기화 변경분만 반영, 캘린더별 개별 "지금 동기화" 버튼 (5.4~5.5절) | 완료 | 스냅샷 컬럼(0026) 기반 diff |
| 정기 일정(과목 아닌 반복 일정) (6.9절) | 완료 | |
| 과제 모아보기, 과목 내 과제 중복 감지 (6.10절) | 완료 | PostgREST 자기참조 FK 임베드 방향 버그 수정 포함 |
| 시험 탭, 대체 과제의 과제/시험 동시 노출 (6.11절) | 완료 | 홈 "다가오는 시험" 대체 과제 누락 버그 수정 포함 |
| 시험 대비 플랜 — 미리보기 후 확정 배치 (6.12절) | 완료 | `placeStudyBlocks` 재사용 |
| 수업 후 체크인 닫기 기록, 캘린더 동기화 과목 중 자동 숨김 (6.13절) | 완료 | |
| 캘린더 가져오기-기존 과제 중복 표시, 과목 코드 매핑 (6.14절) | 완료 | |
| 주별 캘린더 과목별 색상 + 범례, 학기 탭과 색상 통일 (7.5절) | 완료 | |
| 자동 배치 결과 화면 미리보기/확정 분리 (7.6절) | 완료 | 데이터 손실 위험 버그 수정 — `dryRun` |
| 퀵애드 결과 수정, 배치 보류 옵션, 과목 자동 매칭 공백 처리 (7.7절) | 완료 | |
| 로고 클릭 → 홈 이동 (7.8절) | 완료 | |
| 총 학습시간 산정·과목별 가중치 배분(`W_i=I_i×A_i×U_i`) (4.2~4.3절) | 시험 플랜에 완료 | 평상시 과제 배치는 2단 정렬 유지(과제별 예상 시간 입력 필요) |
| 수면 시간 기반 탐색 범위 (4.5절) | 완료 | 미입력 시 08:00~23:00 |
| 파일럿 지표 백오피스(`/admin/metrics`), 접속 기록 (11절) | 완료 | 마이그레이션 0038 |
| 배치 이유 A/B 실험 (11절) | 접음 | 파일럿 규모로는 검증력 부족 — 모두에게 이유 표시 |
| 음성 입력 정확도 개선(녹음 직접 분석·과목 목록 힌트), 누르는 동안 녹음, AI 자동 재시도 (8.1절) | 완료 | |
| 약속 사전 재배치, 하루 비우기, 날짜 되묻기 (8.2절) | 완료 | |
| 공통 재배치 계산, 못 한 공부 다시 배치, 겹침 재배치 중복 버그 수정 (8.3절) | 완료 | |
| 과제 단위 공부 시간 잡기, 완료 시 남은 일정 정리, 마감 앞당김 시 옮기기, 마지막 공부 후 확인 (8.4절) | 완료 | |
| 하루 최대 학습 시간 설정을 모든 배치에 반영, 학습 강도 상/중/하 (8.5절) | 완료 | |
| 집중 시작 알림, 알림 종류별 설정, 무시 5번 자동 끄기, 아침 요약·저녁 스트릭 개편 (8.6절) | 완료 | 마이그레이션 0041·0042, pg_cron 등록 필요 |
| 개인정보 동의(회원가입·`/consent`), 오류 자동 기록·`/admin/errors` (8.7절) | 완료 | 마이그레이션 0040, 동의서 문구 법률 검토 전 |
| 비밀번호 찾기·재설정, 인증 메일 재발송, 첫 사용 안내 카드 (8.8절) | 완료 | |
| 모드 다각화·간격 복습 (4.4·4.6절) | 설계 완료, 착수 예정 | 복습 간격·모드별 상한 등 팀 결정 필요 — 파일럿 데이터 보고 결정 |
| 빈 시간 탐색 구조 개선 (4.8절) | 설계 완료, 착수 예정 | |

> 위 상태는 설계 문서 기준이며, 실제 커밋 반영 여부는 저장소 히스토리를 기준으로 확인.

---

## 11. 검증 방법론

- **지표 정의**: README의 표(배치 실행률, 2주 재방문율, 캘린더 통합 사용률)를 `/admin/metrics`에서 실제 데이터로 집계한다(`computePilotMetrics`, 명세서 #25). "이날 이후 가입자만" 필터로 파일럿 전 테스터를 빼고 볼 수 있다.
- **배치 이유 A/B 실험은 접었다**: 처음엔 가입 순서대로 번갈아 "이유 보임/숨김" 그룹을 나눠(`profiles.experiment_group`, 0038) 두 그룹의 실행률 차이(+10%p)를 보려 했다. 하지만 사람마다 실행률 편차가 커서 이 차이를 우연과 구분하려면 그룹당 100명 가까이 필요한데, 파일럿은 30~50명(그룹당 15~25명)이다. 게다가 숨김 그룹은 이 앱의 핵심인 "옮긴 이유"를 못 보게 된다. 그래서 `useShowPlacementReasons`가 항상 true를 돌려주게 해 모두에게 이유를 보여주고(그룹 값·배정 트리거는 DB에 남겨둠), 이유가 도움이 됐는지는 파일럿 후 설문·인터뷰로 본다. 나중에 규모가 커지면 같은 사람이 "보임 주/숨김 주"를 모두 겪는 교차 설계로 다시 볼 수 있다.
- **알림 효과**: `focus_start_alerts`에 알림마다 반응 여부가 남는다. `/admin/metrics`의 "측정 보완 지표"에서 반응률과, 알림이 간 블록 / 안 간 블록의 이행률을 보여준다(관찰 비교라 인과로 보지 않는다).
- **측정 보완(마이그레이션 0043)**: 파일럿 검증 계획(기존 1주 회고 vs Snoti 1주)에 맞춰 네 가지를 더 기록한다. ① 학습 이행률을 분 기준으로(Σ min(실제, 예정) ÷ Σ 예정, 시간이 지났는데 아무 표시 없는 블록은 "미기록"으로 따로) ② 완료 방식 `schedule_blocks.completion_method`(focus / manual = 앱 없이 완료 / adhoc = 즉석 기록, adhoc은 분모에서 뺌) ③ AI 추천 수용률 — 처음 AI가 배치했는지 `originally_ai_placed`(insert 트리거로 고정)와, 사용자가 AI 블록을 직접 옮기기/나누기/지우기 한 기록 ④ 재조정 제안에서 무엇을 골랐는지(못 한 공부·약속·마감 변경·겹침·집중 모드 미완료). ③④는 `pilot_events`(쓰기 전용, 입력 내용은 넣지 않음)에 남기고, 계산은 `computeMeasurementMetrics`(`src/lib/pilot/metrics.ts`)가 한다. 기록 실패나 마이그레이션 전 상태는 사용자 화면에 영향을 주지 않는다.
- **운영 중 문제 발견**: 참가자가 말해주지 않아도 `/admin/errors`에서 오류를 겪은 사람 수 순으로 본다. 개인정보 동의서에 오류 기록을 수집 항목으로 넣었고, 파일럿이 끝나면 전부 지운다.
- **파일럿 운영**: 소규모(30~50명) 학생 네트워크를 대상으로 최소 2주 운영한다. 모집은 팀이 이미 관계를 맺고 있는 학생들을 통해 진행하고, 이전에 수행한 학습 습관 설문 결과를 온보딩 기본값(기본 선호 시간대, 기본 하루 학습량) 설계에 참고한다.
- **다음 설계로의 연결**: 정식 파일럿 전에도 친구·동료에게 먼저 공유해 받는 사용 후기와 이전에 진행했던 학습 습관 설문 결과를 4.4절의 모드별 기본 가중치 설계에 참고한다. 파일럿에서 쌓인 완료율·재구성 빈도·과목별 소요시간 오차는 이후 4.7절의 개인화 보정, 4.3절의 `W_i` 가중치를 다시 튜닝하는 데 사용한다.

---

## 12. 다음 단계 (착수 순서 제안)

중간 발표 피드백(입력 편의, 사전·사후 재조정, 리마인드의 근거와 조절)을 8장으로 반영했다. 다음 무게중심은 **실제 파일럿 운영**이다. 출시 전 확인 절차는 `docs/pilot-launch-checklist.md`.

1. 마이그레이션 0040·0041·0042·0043·0044 적용, `CRON_SECRET` 설정, 집중 시작 알림용 pg_cron 등록(체크리스트 4-1), 휴대폰에서 푸시·집중 시작 알림 확인
2. 개인정보 동의서 문구를 팀·지도교수님과 검토
3. 파일럿 모집·운영(최소 2주) — 시작일을 정해 `/admin/metrics`의 "이날 이후 가입자만"에 넣고 본다
4. 파일럿 데이터로 정할 것: 알림 효과 집계 화면(알림 받은 공부 vs 안 받은 공부), 학습 강도 프리셋 값, 4.6절 간격 복습의 기본값
5. 남은 재조정 상황: 미완료 이유 한 번 탭 기록, 휴강 처리, 배치 확인 화면의 "나중에 하기"
6. 과제별 예상 학습시간 입력을 추가하고, 평상시 과제 배치에도 4.3절 가중 배분 적용
7. 4.8절 빈 시간 탐색 구조 개선 — 배치·재배치 요청이 잦아지는 시점에 우선순위 상향
