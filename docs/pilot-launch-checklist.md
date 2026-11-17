# 파일럿 출시 전 체크리스트

배포 직전·직후에 위에서부터 순서대로 확인해요. 한 칸이라도 실패하면 파일럿 모집을 시작하지 말고 먼저 고쳐요.

## 1. DB 마이그레이션 (배포 **전**)

Supabase 대시보드 → SQL Editor에서 실행해요.

1. 먼저 아래 쿼리로 **이미 적용된 마이그레이션인지** 확인해요. 각 줄이 `true`면 이미 적용된 거예요.
   ```sql
   select
     exists(select 1 from information_schema.columns where table_name='courses' and column_name='exam_plan_settings') as m0030,
     exists(select 1 from information_schema.columns where table_name='semesters' and column_name='custom_label') as m0037,
     exists(select 1 from information_schema.columns where table_name='profiles' and column_name='experiment_group') as m0038,
     exists(select 1 from information_schema.columns where table_name='profiles' and column_name='bedtime') as m0039,
     exists(select 1 from information_schema.tables where table_name='client_errors') as m0040,
     exists(select 1 from information_schema.tables where table_name='focus_start_alerts') as m0041,
     exists(select 1 from information_schema.columns where table_name='profiles' and column_name='focus_start_daily_limit') as m0042,
     exists(select 1 from information_schema.tables where table_name='pilot_events') as m0043,
     exists(select 1 from information_schema.columns where table_name='schedule_blocks' and column_name='rebalanced_at') as m0044,
     exists(select 1 from information_schema.tables where table_name='conflict_dismissals') as m0045,
     exists(select 1 from information_schema.tables where table_name='recurring_event_exceptions') as m0047,
     exists(select 1 from information_schema.columns where table_name='recurring_event_exceptions' and column_name='deleted_blocks') as m0048,
     exists(select 1 from pg_proc where proname='restore_recurring_occurrence' and pronargs=2) as m0049;
   ```
2. `false`인 것만, **번호 순서대로** 파일 내용을 붙여넣어 실행해요. (`supabase/migrations/0038_pilot_metrics.sql` → `0039_sleep_schedule.sql` → `0040_client_errors.sql` → `0041_notification_preferences.sql` → `0042_focus_start_daily_limit.sql` → `0043_pilot_measurement.sql` → `0044_rebalance_tracking.sql` → `0045_conflict_dismissals.sql` → `0047_recurring_event_exceptions.sql` → `0048_recurring_exception_undo.sql` → `0049_restore_with_overlap.sql`)
   - 0046은 아직 없는 번호예요(다른 작업용으로 비어 있음). 0047·0048은 파일 맨 앞에 `begin;`, 맨 끝에 `commit;`을 붙여 한 번에 실행해요 — 중간에 오류가 나면 전부 없던 일이 돼요
   - 0037 이전 것 중에 `false`가 있으면, 그 번호부터 차례로 실행해요
3. 같은 파일을 두 번 실행하면 "이미 있음" 에러가 나요 — 1번 확인을 꼭 먼저 하세요

## 2. 환경변수 (Vercel → Settings → Environment Variables)

`.env.local`에 있는 값이 Vercel(Production)에도 다 있는지 확인해요:
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `NOTIFICATIONS_WEBHOOK_SECRET`, `ADMIN_FEEDBACK_PASSWORD`, `CRON_SECRET`

- [ ] Production에 `CRON_SECRET`과 `NOTIFICATIONS_WEBHOOK_SECRET`이 **꼭 있어야** 해요 — 없으면 예약 작업과 푸시 웹훅을 전부 거부해서 알림이 멈춰요. Supabase 웹훅에는 `x-webhook-secret` 헤더로 같은 값을 넣어야 해요
- [ ] Production에 `MOCK_AI=true`가 **없어야** 해요 — 이 값이 `true`일 때만 가짜 AI 모드가 켜져서 강의계획서·빠른 입력 분석이 가짜 결과를 돌려줘요 (`src/lib/gemini.ts`). `MOCK_AI=false`는 그대로 둬도 괜찮아요

## 3. 배치 이유 표시 (배포 후)

배치 이유 A/B 실험은 접었다(implementation.md 11절) — 모든 사용자에게 이유가 보여야 한다.

- [ ] 테스트 계정 두 개를 연달아 새로 가입 → 둘 다 빠른 입력 결과 화면에 "배치 이유"가 보여야 함
- [ ] 약속 재배치·못 한 공부 다시 배치 확인 화면에도 옮긴 이유가 보여야 함

## 4. 웹 푸시 알림 (배포 후 — 공개 도메인이 있어야 동작)

1. Supabase → Database → Webhooks에 `notifications` 테이블 INSERT 웹훅이 있는지 확인
   - URL: `https://<배포 도메인>/api/notifications/webhook`
   - HTTP 헤더: `x-webhook-secret: <NOTIFICATIONS_WEBHOOK_SECRET 값>`
2. 휴대폰에서 앱을 홈 화면에 추가(iOS는 **홈 화면에 추가한 앱에서만** 푸시가 와요) → 설정에서 알림 켜기
- [ ] 다른 계정에서 친구 요청 → 휴대폰에 푸시가 옴
- [ ] 안 오면: Supabase Webhooks의 최근 호출 기록에서 응답 코드 확인 (401 = 시크릿 불일치, 500 = VAPID 환경변수 누락)
- [ ] Vercel → Cron Jobs에서 `daily-focus`(밤 9시 저녁 리마인더), `daily-summary`(아침 8시 요약)가 최근에 성공했는지 확인

### 4-1. 집중 시작 알림 (5분마다 확인 — Supabase pg_cron)

Vercel 무료 플랜 크론은 하루 1번만 돌 수 있어서, "곧 시작하는 공부가 있나?"를 5분마다 확인하는 일은
Supabase가 대신 우리 서버를 부르게 한다. **0041 마이그레이션과 배포가 끝난 뒤** 한 번만 하면 된다.

1. Vercel 환경변수에 `CRON_SECRET`이 있어야 한다 (없으면 Add New로 아무 긴 문자열을 넣고 Redeploy)
2. SQL Editor에서 아래를 실행한다 — `여기에_CRON_SECRET_값` 부분만 Vercel에 넣은 값으로 바꾼다
   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net;
   select cron.schedule(
     'snoti-focus-start',
     '*/5 * * * *',
     $$
     select net.http_post(
       url := 'https://snoti.vercel.app/api/reminders/focus-start',
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'Authorization', 'Bearer 여기에_CRON_SECRET_값'
       ),
       body := '{}'::jsonb
     );
     $$
   );
   ```
3. 10분쯤 뒤 `select status_code, content::text, created from net._http_response order by created desc limit 3;`
   → `{"evaluated":..,"sent":..}` 형태면 정상, `unauthorized`면 시크릿 값이 다름
- 잘못 넣었으면 `select cron.unschedule('snoti-focus-start');`로 지우고 2번을 다시 한다
- [ ] 휴대폰에서 알림 켜기 → 10~15분 뒤 시작하는 공부를 하나 만들어두기 → 시작 5~10분 전에 "🎯 ○○ 시간이에요" 알림이 오고, 누르면 그 공부의 집중 모드가 열림
- [ ] 설정 → 알림 받기 아래에 종류별 스위치 4개가 보임

## 5. 수면 시간 · 지표 화면 (배포 후)

- [ ] 설정에서 수면 시간 입력 → 저장되고, 새로고침해도 유지됨
- [ ] `/admin/metrics`에 팀 비밀번호로 들어가면 4개 카드가 뜸 (데이터가 없으면 "—")
- [ ] 아무 화면이나 열고 나서 `select * from app_visits order by created_at desc limit 5;`에 오늘 날짜 행이 생김

## 5-1. 개인정보 동의 · 오류 기록 (배포 후)

- [ ] 동의서 문구(`src/lib/consent.ts`)를 팀·지도교수님과 확인 — 법률 검토를 거친 문구가 아님
- [ ] 새로 가입: 동의 체크 안 하면 "회원가입" 버튼이 안 눌림
- [ ] 구글 로그인으로 처음 들어오면 `/consent` 화면이 뜨고, 동의하면 홈으로 감
- [ ] `/admin/errors`에 팀 비밀번호로 들어가짐 (오류가 없으면 "기록된 오류가 없어요")
- [ ] 파일럿 종료 후: `/admin/errors` 맨 아래 "오류 기록 전부 지우기"

## 6. 파일럿 시작

- [ ] 시작일을 정하고 팀에 공유 → 지표를 볼 때 `/admin/metrics`의 "이날 이후 가입자만"에 그 날짜를 넣어요
- [ ] 2주차 재방문율은 **시작일 + 14일 이후**부터 숫자가 나와요
