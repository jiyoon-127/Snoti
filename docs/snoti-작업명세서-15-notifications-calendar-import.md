# 작업 명세서 #15 — 알림 인프라 + 친구/응원 알림 + 캘린더 가져오기(import)

> 지난번에 앱에서 부족해 보이는 부분을 짚었었는데, 실제 코드를 다시 확인해보니 세 가지가 전부 확인됐어요: (1) 푸시/리마인더 알림 인프라가 아예 없음(서비스워커·web-push 의존성·notifications 테이블 전부 없음), (2) 캘린더는 내보내기(export)만 있고 가져오기(import)는 없음, (3) 친구 요청·응원은 DB에만 조용히 기록될 뿐 상대방에게 알려주는 장치가 전혀 없음 — 특히 응원은 받은 사람 쪽에서 볼 수 있는 화면 자체가 없고(`loadFriends`가 "내가 보낸 응원"만 조회), 친구 요청도 "친구 추가" 패널을 직접 열어야만 보여서(하단 탭에 배지 없음) 놓치기 쉬워요.
>
> 이 스펙은 이 세 가지를 하나의 알림 인프라(웹 푸시 + 인앱 알림함) 위에서 함께 해결해요.

## 0. 확인된 현황 (검증 결과)

- `package.json`에 `web-push`/서비스워커 관련 의존성 없음, `public/`에 서비스워커 파일 없음, `manifest.ts`는 아이콘 파일도 아직 placeholder(TODO) 상태 — 알림은 물론 오프라인 지원도 없음
- `src/app/api/calendar/`에는 `export.ics/route.ts`만 있음 — 가져오기(import) 엔드포인트 없음
- `src/lib/supabase/friends.ts`: `sendFriendRequest`/`acceptFriendRequest`/`sendCheer` 전부 DB insert/update만 하고 끝남. 상대방에게 알려주는 코드 없음
- `loadFriends()`는 `cheers` 테이블에서 `from_user_id = 나`인 것만 조회함 — 즉 **내가 응원받은 기록을 볼 수 있는 화면이 아예 없음**
- `친구` 탭(`BottomNav.tsx`)에는 안 읽은 요청 수를 보여주는 배지가 없고, 받은 친구 요청은 `friends/page.tsx`의 "친구 추가" 패널을 열어야만 보임(기본 접힘 상태)
- `notifications`, `push_subscriptions` 같은 테이블은 `supabase/migrations/`에 없음 (0001~0008까지 확인)

## 1. 범위

**포함:**
1. 웹 푸시 알림 인프라 신설 (서비스워커, 구독 저장, 발송)
2. 인앱 알림함 신설 (배지 + 목록) — 푸시 권한을 안 줘도 최소한 이건 항상 동작
3. 친구 요청 도착 / 수락됨 / 응원 받음 → 알림 발송 (DB 트리거 기반)
4. 오늘 아직 집중을 시작 안 했을 때 하루 1회 리마인더 (선호 학습시간대 기준)
5. 캘린더 가져오기(import) v0 — ICS 파일 업로드 또는 공개 ICS URL로 외부 일정을 개인 일정(tone=personal)으로 가져와 AI 배치가 그 시간을 피하게 함

**포함 안 함:**
- 네이티브 모바일 푸시(APNs/FCM) — PWA 웹 푸시만
- 캘린더 양방향 동기화(Snoti 일정을 구글 캘린더에 실시간 반영) — 기존 ICS export로 충분, 이번엔 가져오기만
- 외부 캘린더 자동/백그라운드 동기화 — export와 동일하게 사용자가 버튼을 눌렀을 때만 동기화(옵트인 원칙 유지)
- 알림 세부 설정(카테고리별 on/off) — 이번엔 전체 on/off 토글 하나로 시작

## 2. 데이터 모델 변경 — `supabase/migrations/0009_notifications.sql`

```sql
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade, -- 받는 사람
  actor_user_id uuid references auth.users(id) on delete set null,   -- 발생시킨 사람 (없을 수도 있음, 예: 시스템 리마인더)
  type text not null check (type in ('friend_request', 'friend_accepted', 'cheer', 'daily_reminder')),
  payload jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);

create table calendar_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,          -- 사용자가 붙인 이름, 예: "학교 셔틀 캘린더"
  source_url text,              -- URL 구독형일 때만
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

alter table schedule_blocks
  add column calendar_import_id uuid references calendar_imports(id) on delete cascade,
  add column external_uid text; -- ICS UID, 재동기화 시 upsert 기준

create unique index schedule_blocks_external_uid_idx
  on schedule_blocks (user_id, external_uid) where external_uid is not null;

-- RLS: 본인 것만 select, is_read는 본인만 update
alter table notifications enable row level security;
create policy "select own notifications" on notifications for select using (auth.uid() = user_id);
create policy "update own notifications" on notifications for update using (auth.uid() = user_id);
-- insert는 트리거(security definer)에서만 발생 — 클라이언트 direct insert 정책은 만들지 않음

alter table push_subscriptions enable row level security;
create policy "manage own push subscriptions" on push_subscriptions for all using (auth.uid() = user_id);

alter table calendar_imports enable row level security;
create policy "manage own calendar imports" on calendar_imports for all using (auth.uid() = user_id);

-- 트리거: 친구 요청 도착
create or replace function notify_friend_request() returns trigger
language plpgsql security definer as $$
begin
  if new.status = 'pending' then
    insert into notifications (user_id, actor_user_id, type)
    values (new.friend_user_id, new.user_id, 'friend_request');
  end if;
  return new;
end;
$$;
create trigger on_friendship_insert after insert on friendships
  for each row execute function notify_friend_request();

-- 트리거: 친구 요청 수락됨 (요청 보낸 사람에게 알림)
create or replace function notify_friend_accepted() returns trigger
language plpgsql security definer as $$
begin
  if old.status = 'pending' and new.status = 'accepted' then
    insert into notifications (user_id, actor_user_id, type)
    values (new.user_id, new.friend_user_id, 'friend_accepted');
  end if;
  return new;
end;
$$;
create trigger on_friendship_update after update on friendships
  for each row execute function notify_friend_accepted();

-- 트리거: 응원 받음
create or replace function notify_cheer() returns trigger
language plpgsql security definer as $$
begin
  insert into notifications (user_id, actor_user_id, type)
  values (new.to_user_id, new.from_user_id, 'cheer');
  return new;
end;
$$;
create trigger on_cheer_insert after insert on cheers
  for each row execute function notify_cheer();
```

기존 `sendFriendRequest`/`acceptFriendRequest`/`sendCheer` 코드는 그대로 두면 됨 — 알림은 트리거가 알아서 만듦.

## 3. 로직

### 3-1. `src/lib/supabase/notifications.ts` (신규)
```ts
export type AppNotification = {
  id: string;
  type: "friend_request" | "friend_accepted" | "cheer" | "daily_reminder";
  actorName: string | null;
  isRead: boolean;
  createdAt: string;
};

export async function loadNotifications(supabase: TypedClient): Promise<AppNotification[]>
export async function loadUnreadCount(supabase: TypedClient): Promise<number>
export async function markAllRead(supabase: TypedClient): Promise<void>
export async function markRead(supabase: TypedClient, id: string): Promise<void>
```
(`actorName`은 `actor_user_id`로 `profiles.display_name` 조인해서 채움)

### 3-2. 웹 푸시 발송 — Supabase Database Webhook
- Supabase 대시보드(또는 `supabase/config.toml`)에서 `notifications` 테이블 insert 이벤트에 대한 Database Webhook을 새 API 라우트로 연결: `POST /api/notifications/webhook`
- 이 라우트가 하는 일: 요청 바디의 `record.user_id`로 `push_subscriptions` 조회 → `web-push` 라이브러리로 각 구독에 발송 (제목/본문은 `type`별 고정 문구, 예: "OO님이 친구 요청을 보냈어요")
- `web-push` npm 패키지 추가 필요. VAPID 키는 `npx web-push generate-vapid-keys`로 1회 생성해서 `.env.local`에 `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:...` 저장 (공개키는 `NEXT_PUBLIC_VAPID_PUBLIC_KEY`로 별도 노출)
- 발송 실패(구독 만료 등)는 조용히 무시 — 어차피 `notifications` 테이블에 인앱 알림은 이미 남아있음

### 3-3. 구독 등록 — `POST /api/push/subscribe`, `POST /api/push/unsubscribe` (신규)
- 로그인한 사용자 기준으로 `push_subscriptions`에 upsert/delete

### 3-4. 하루 1회 리마인더 — `POST /api/reminders/daily-focus` (신규, cron 전용)
- Vercel Cron(또는 Supabase pg_cron)이 하루 여러 번(예: 매시 정각) 호출
- 로직: 각 사용자의 `preferred_study_windows`에서 오늘 요일의 첫 시작 시각을 구하고, 그 시각을 지났는데 오늘 `schedule_blocks`가 `status='completed'`인 게 하나도 없으면 `notifications`에 `daily_reminder` 삽입 (하루 최대 1개만 — 오늘자 `daily_reminder`가 이미 있으면 건너뜀)
- 이 라우트는 서비스 역할 키(`SUPABASE_SERVICE_ROLE_KEY`, 신규 env)로 여러 사용자 데이터를 조회해야 함 — 처음 쓰는 패턴이라 `.env.local`에 추가 필요

### 3-5. 캘린더 가져오기 — `src/lib/scheduling/ics.ts`에 파서 추가
```ts
export function parseIcsCalendar(icsText: string): IcsEvent[]
```
- RFC5545 파싱을 직접 구현하기보다 `ical.js`(또는 `node-ical`) 패키지 추가를 권장 — 반복 이벤트(RRULE)까지 직접 짜면 이번 스펙 범위를 넘어감
- `POST /api/calendar/import` (신규): body로 ICS 텍스트 또는 URL을 받아 파싱 → `calendar_imports` upsert(같은 URL/라벨이면 갱신) → 파싱된 이벤트를 `schedule_blocks`에 `tone='personal'`, `is_ai_placed=false`, `calendar_import_id`, `external_uid` 채워서 upsert(`external_uid` 유니크 인덱스 기준) → 이번 동기화에 없는(=삭제된) 기존 `external_uid`는 정리

## 4. 화면/로직

### 4-1. 알림 배지 — `BottomNav.tsx`
- "친구" 탭 아이콘 우측 위에 안 읽은 알림 수 배지(빨간 점 또는 숫자) 추가 — `loadUnreadCount` 폴링(예: 30초 간격) 또는 포커스 시 재조회

### 4-2. 알림함 화면 — 신규 `src/app/(main)/notifications/page.tsx`
- 헤더: "알림" + "모두 읽음" 버튼
- 리스트: 타입별 문구("OO님이 친구 요청을 보냈어요" / "OO님이 친구가 되었어요" / "OO님이 응원을 보냈어요" / "오늘 아직 집중을 시작하지 않았어요") + 상대 시간(예: "3분 전")
- 항목 탭 시 `markRead` 호출 후 관련 화면으로 이동 (`friend_request`/`friend_accepted` → `/friends`, `cheer` → `/friends`, `daily_reminder` → `/home`)
- 진입 경로: `친구` 탭 배지를 누르면 이동, 또는 홈 화면 상단에 종 모양 아이콘 추가

### 4-3. 알림 권한 설정 — `settings/page.tsx`에 섹션 추가
- "알림 받기" 토글(`ToggleSwitch` 재사용) — 켜면 `Notification.requestPermission()` → 서비스워커 등록(`public/sw.js`, 신규) → `pushManager.subscribe()` → `/api/push/subscribe`로 전송
- 꺼짐 상태에서도 인앱 알림함은 항상 동작(권한과 무관) — 옵트인은 "푸시"에만 적용

### 4-4. 응원 받음 표시 — `friends/page.tsx` / `FriendRow.tsx`
- `loadFriends()`가 "내가 응원받은" 정보도 함께 내려주도록 확장(오늘 나를 응원한 친구 이름 목록) → 상단에 "오늘 OO님이 응원을 보냈어요" 배너 1줄 추가 (지금은 이 정보 자체가 어디에도 없음)

### 4-5. 캘린더 가져오기 UI — `settings/page.tsx`에 섹션 추가 (신규 컴포넌트 `CalendarImportField.tsx`)
- ICS 파일 업로드 버튼 + "공개 URL로 가져오기" 입력창 + "지금 동기화" 버튼
- 동기화 완료 시 "N개 일정을 가져왔어요" 안내, 마지막 동기화 시각 표시
- 가져온 일정은 `/semester` 캘린더 뷰나 `TodaySchedule`에 기존 `personal` 톤 색상으로 자연스럽게 섞여 보임(새 UI 불필요, 기존 톤 스타일 재사용)

## 5. 수용 기준
- [ ] 친구 요청을 보내면 받는 사람의 `친구` 탭에 배지가 뜨고, 알림함에 "OO님이 친구 요청을 보냈어요"가 보인다
- [ ] 응원을 보내면 받는 사람이 알림함과 `/friends` 배너에서 확인할 수 있다 (지금은 전혀 안 보임 → 해결됨)
- [ ] 설정에서 "알림 받기"를 켜면 브라우저 푸시 권한을 요청하고, 이후 친구 요청/응원 시 실제 푸시가 온다 (권한을 안 줘도 인앱 알림함은 동작)
- [ ] 선호 학습시간대 시작 시각이 지났는데 오늘 완료한 학습 블록이 없으면 하루 1번 리마인더가 온다
- [ ] 설정에서 ICS 파일 업로드 또는 공개 URL로 외부 일정을 가져오면 개인 일정으로 등록되고, 이후 AI 배치가 그 시간대를 피한다
- [ ] 같은 캘린더를 다시 동기화하면 중복 생성 없이 갱신되고, 삭제된 이벤트는 정리된다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드
- `src/lib/supabase/friends.ts` — `sendFriendRequest`/`acceptFriendRequest`/`sendCheer`, 트리거로 대체할 지점들
- `src/app/(main)/friends/page.tsx`, `FriendRow.tsx` — 응원 배너 추가할 위치
- `src/components/layout/BottomNav.tsx` — 배지 추가할 위치
- `src/app/(main)/settings/page.tsx`, `ToggleSwitch.tsx`, `PreferredWindowsField.tsx` — 알림/캘린더 가져오기 섹션을 추가할 패턴 참고
- `src/lib/scheduling/ics.ts`(`buildIcsCalendar`) — `parseIcsCalendar` 추가할 파일
- `src/app/api/calendar/export.ics/route.ts` — 신규 `/api/calendar/import` 라우트의 인증/구조 참고
- `src/lib/scheduling/placeStudyBlocks.ts` — `schedule_blocks`를 빈 시간 계산에 쓰는 로직 (가져온 개인 일정이 자동으로 반영되는지 확인용, 로직 변경 불필요)
- `src/lib/supabase/checkins.ts`, `FatigueCheckinCard.tsx` — 리마인더 조건에 참고할 체크인 패턴

## 7. 진행 방식
1. 데이터 모델(0009 마이그레이션) + 트리거 — 위험 적고 다른 작업의 전제조건
2. 인앱 알림함(배지 + `/notifications` 화면) — 푸시 없이도 바로 가치 있고, 응원/친구요청 가시성 문제를 즉시 해결
3. 웹 푸시(서비스워커 + 구독 + 발송) — 인프라 작업이라 가장 오래 걸림, 인앱 알림함이 이미 있으니 급하지 않으면 다음 순서로 미뤄도 됨
4. 하루 리마인더 cron — 3번 인프라 위에 얹는 마지막 조각
5. 캘린더 가져오기 — 나머지와 독립적이라 병렬로 진행 가능

**우선순위**: 1~2번(데이터 모델 + 인앱 알림함)이 P0 — 지금 아예 안 보이던 걸 보이게 만드는 부분. 3~4번(푸시+리마인더 cron)은 P1 — 인프라 공수가 있어서 시간 되는 만큼. 5번(캘린더 가져오기)은 P1~P2 — 기존 export 원칙을 그대로 따르면 되고, 다른 작업과 의존관계가 없어서 언제 해도 됨.
