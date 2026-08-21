# 작업 명세서 #9 — 친구 기능 (추가·스트릭 확인·함께 집중·응원)

> 참고로 이 기능은 원래 기획안에서 "2차 확장 기능"으로 분류돼 있던 항목이에요(MVP 1차 목록에는 없었어요). 그래도 요청하신 대로 이번에 구현할 수 있게 명세서를 만들었어요. `/friends` 화면은 이미 만들어져 있지만 전부 가짜 데이터(`mockFriends.ts`)라서, 친구 추가·수락·스트릭 확인·응원까지 전부 실제로 동작하게 만드는 라운드예요.

## 0. 먼저 알아야 할 것 — 왜 이번엔 신경 쓸 게 좀 많은지

지금까지 만든 기능은 전부 "내 데이터만 보면 되는" 구조였어요. 그래서 `courses`, `schedule_blocks`, `streak_activity` 같은 테이블은 Supabase의 RLS(Row Level Security, 행 단위 접근 제어)가 "본인 것만 보이게" 자동으로 막아주고 있었죠. 그런데 친구 기능은 "다른 사람의 스트릭"이나 "다른 사람이 지금 집중 중인지"를 봐야 하니까, 이 규칙을 일부 열어줘야 해요.

여기서 두 가지를 조심해야 해요:

1. **필요 이상으로 열면 안 돼요.** 예를 들어 `schedule_blocks`를 친구한테 통째로 열어주면, 친구가 API를 직접 호출해서 내 과제 제목·과목명까지 볼 수 있게 돼요(기획서 mockup에도 "과목명 비공개"라고 명시돼 있어요). 그래서 이번 라운드는 테이블 전체를 여는 대신, **꼭 필요한 정보만 골라 돌려주는 함수(SQL 함수, RPC)**를 통해서만 친구 정보를 노출해요.
2. **기존 코드 중 일부가 지금 "RLS가 알아서 걸러주겠지" 하고 명시적인 `user_id` 조건 없이 조회하고 있어요** (`loadStreakInfo`, `loadScheduleBlocks` 등). 지금까진 문제없었지만(RLS가 본인 것만 보여줬으니까), 이번에 관련 테이블의 RLS를 일부 넓히면 이 함수들이 갑자기 "나 + 친구" 데이터가 섞여서 나올 위험이 있어요. 그래서 명세서 #8에서 이 부분을 먼저 명시적으로 고쳐두기로 했어요 — **#8을 먼저 끝내고 이 명세서를 진행해주세요.**

## 1. 범위

**포함:**
1. 친구 코드(짧은 6자리 코드)로 친구 요청 보내기 / 받은 요청 수락·거절하기
2. 친구 목록 화면 — 실제 표시 이름, 실제 스트릭 일수, "지금 집중 중" 여부(과목명은 안 보임)
3. 응원 보내기 — 실제로 저장되고, 같은 날 같은 친구한테 또 누르면 비활성화
4. `/friends`에서 필요한 데이터는 모두 실제 Supabase 데이터로 교체

**포함 안 함:**
- 공동 목표 설정 — 다음 라운드
- "같이 집중하기" 버튼을 눌렀을 때의 실시간 동기화(화상, 실시간 상태 업데이트 등) — 이번엔 그냥 내 `/focus` 화면으로 이동하는 정도로 유지 (지금 mock 컴포넌트가 이미 이렇게 되어 있어요)
- 친구 삭제/차단 UI — DB 정책은 만들어두지만 화면은 다음 라운드
- 실시간 알림(친구 요청 왔을 때 푸시 등) — 이번엔 화면 들어갈 때 한 번 조회하는 정도로 충분

## 2. 데이터 모델 변경 — `supabase/migrations/0005_friends.sql`

```sql
-- 1) 프로필에 "친구 코드" 추가 — 친구가 나를 찾을 때 쓰는 짧은 코드
alter table public.profiles
  add column friend_code text unique not null
  default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));

-- 2) 프로필은 이름/코드만 있는 가벼운 정보라, 로그인한 사용자라면 누구나 조회 가능하게 (친구 코드로 찾기 위해 필요)
create policy "profiles are visible to any signed-in user"
  on public.profiles for select
  to authenticated
  using (true);

-- 3) friendships — 수락/거절(업데이트), 취소/삭제 정책이 빠져 있었으므로 추가
create policy "friendships are updatable by the recipient"
  on public.friendships for update
  using (auth.uid() = friend_user_id)
  with check (auth.uid() = friend_user_id);

create policy "friendships are deletable by either side"
  on public.friendships for delete
  using (auth.uid() = user_id or auth.uid() = friend_user_id);

-- 4) 응원 기록
create table public.cheers (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references auth.users (id) on delete cascade,
  to_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index cheers_to_user_id_idx on public.cheers (to_user_id);

alter table public.cheers enable row level security;

create policy "cheers are visible to sender or receiver"
  on public.cheers for select
  using (auth.uid() = from_user_id or auth.uid() = to_user_id);

create policy "cheers are insertable by the sender, to an accepted friend"
  on public.cheers for insert
  with check (
    auth.uid() = from_user_id
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.user_id = auth.uid() and f.friend_user_id = cheers.to_user_id)
          or (f.friend_user_id = auth.uid() and f.user_id = cheers.to_user_id)
        )
    )
  );

-- 5) 친구의 스트릭용 활동 날짜만 골라서 돌려주는 함수 (accepted 친구만, 최근 날짜만)
create or replace function public.get_friend_streak_activity(friend_ids uuid[], since_date date)
returns table (user_id uuid, activity_date date)
language sql
security definer
set search_path = ''
as $$
  select sa.user_id, sa.activity_date
  from public.streak_activity sa
  where sa.user_id = any(friend_ids)
    and sa.activity_date >= since_date
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.user_id = auth.uid() and f.friend_user_id = sa.user_id)
          or (f.friend_user_id = auth.uid() and f.user_id = sa.user_id)
        )
    );
$$;

grant execute on function public.get_friend_streak_activity(uuid[], date) to authenticated;

-- 6) 친구가 "지금 집중 중"인지만 알려주는 함수 (제목/과목 등 민감한 정보는 아예 select 안 함)
create or replace function public.get_friend_focus_status(friend_ids uuid[])
returns table (user_id uuid, started_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select sb.user_id, sb.starts_at as started_at
  from public.schedule_blocks sb
  where sb.user_id = any(friend_ids)
    and sb.tone = 'study'
    and sb.status = 'scheduled'
    and now() between sb.starts_at and sb.ends_at
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.user_id = auth.uid() and f.friend_user_id = sb.user_id)
          or (f.friend_user_id = auth.uid() and f.user_id = sb.user_id)
        )
    );
$$;

grant execute on function public.get_friend_focus_status(uuid[]) to authenticated;
```

`schedule_blocks`나 `streak_activity` 테이블 자체의 SELECT 정책은 건드리지 않아요 — 항상 이 두 함수(RPC)를 통해서만 친구 정보를 가져오게 해주세요. 이래야 "본인 것만 보인다"는 기존 규칙이 다른 화면에서 깨지지 않아요.

## 3. 화면/로직

### 친구 코드 표시 + 요청 보내기
`/friends` 상단의 "친구 추가" 버튼을 누르면 (새 화면이든 모달이든) 아래 둘을 보여주세요:
- 내 친구 코드 (`profiles.friend_code`, #7에서 만든 `profile.ts`에 조회 함수 추가하면 돼요) — 복사해서 공유할 수 있게
- 친구 코드 입력창 + "요청 보내기" 버튼:
  1. `supabase.from("profiles").select("id").eq("friend_code", 입력값).maybeSingle()`로 상대 찾기
  2. 못 찾으면 "코드를 다시 확인해주세요"
  3. 내 코드랑 같으면 "본인은 추가할 수 없어요"
  4. `supabase.from("friendships").insert({ user_id: 내id, friend_user_id: 찾은id, status: "pending" })`
  5. 이미 요청했거나 친구인 경우 unique 제약에 걸려 에러 나는데, "이미 친구이거나 요청을 보낸 상태예요"로 안내

### 받은 요청
`friendships`에서 `friend_user_id = 내id and status = 'pending'`인 행 조회 → 상대 이름은 `profiles`에서 조인/추가 조회. 각 행에 수락/거절 버튼:
- 수락: `update friendships set status = 'accepted' where id = ...`
- 거절: `delete from friendships where id = ...`

### 친구 목록
`friendships`에서 `status = 'accepted'`이고 (`user_id = 내id` 또는 `friend_user_id = 내id`)인 행들을 가져와서 상대방 id 목록을 뽑고:
- `profiles`에서 이름 조회 (이제 누구나 조회 가능하니 그대로 `.in("id", 친구id목록)`)
- `supabase.rpc("get_friend_streak_activity", { friend_ids: 친구id목록, since_date: 최근 며칠 전 })` 결과로, 기존 `streak.ts`의 스트릭 계산 로직(연속일 세는 방식)을 그대로 재사용해서 친구별 스트릭 일수 계산 — `loadStreakInfo` 안의 계산 부분을 순수 함수로 뽑아내서 공용으로 쓰면 코드 중복이 없어요
- `supabase.rpc("get_friend_focus_status", { friend_ids: 친구id목록 })` 결과에 있는 사람은 "지금 집중 중"으로 표시 (제목/과목은 절대 안 보여줌 — 함수 자체가 안 돌려주니 걱정 없어요)

기존 컴포넌트(`FriendRow`, `LiveFocusCard`, `FriendAvatar`)는 UI 그대로 두고 넘겨주는 데이터만 실데이터로 바꾸면 돼요.

### 응원 보내기
- 오늘 이미 그 친구한테 보냈는지 확인: `supabase.from("cheers").select("id").eq("from_user_id", 내id).eq("to_user_id", 친구id).gte("created_at", 오늘 00:00 KST)`
- 안 보냈으면 버튼 누를 때 `insert`, 보냈으면 버튼 비활성화(`hasCheered = true`)

### 공동 목표 카드
이번 라운드는 빼주세요 (컴포넌트/문구 삭제하거나 "다음 업데이트에서 추가돼요" 정도로 남겨둬도 됩니다).

## 4. 수용 기준

- [ ] 내 친구 코드를 다른 계정에서 입력해서 요청을 보낼 수 있다
- [ ] 요청받은 쪽에서 수락하면 양쪽 친구 목록에 서로 나타난다
- [ ] 거절하면 요청이 사라지고, 다시 요청을 보낼 수 있다
- [ ] 친구 목록에 표시되는 스트릭 일수가 실제 그 친구의 활동 기록과 맞다
- [ ] 친구가 지금 study 블록 시간대에 있으면 "지금 집중 중"으로 표시되고, 과목명 등 세부 내용은 어디에도 안 보인다
- [ ] 응원 버튼을 누르면 실제로 저장되고, 같은 날 다시 누르면 비활성화돼 있다
- [ ] 친구가 아닌 사용자의 정보(일정, 스트릭 등)는 어떤 화면/API로도 조회되지 않는다
- [ ] `npm run lint`, `npm run build` 통과

## 5. 참고할 기존 코드

- `src/lib/supabase/streak.ts`의 `loadStreakInfo` — 스트릭 계산 로직을 친구용에도 재사용할 수 있게 순수 함수로 분리하는 걸 추천
- `src/lib/supabase/profile.ts` (#7에서 만든 파일) — `friend_code` 조회 로직 추가
- `src/components/features/friends/` 안의 기존 mock 컴포넌트(`FriendRow`, `LiveFocusCard`, `FriendAvatar`, `mockFriends.ts`) — UI는 그대로 두고 데이터만 실데이터로 교체
- `src/app/(main)/friends/page.tsx` — 지금 mock 데이터를 쓰는 화면, 실데이터 로딩으로 교체할 곳

## 6. 진행 방식

이 명세서는 #8(미완료 일정 재구성)에서 `loadStreakInfo`/`loadScheduleBlocks`에 명시적 `user_id` 필터를 추가해둔 다음에 진행해주세요 — 순서가 바뀌면 친구 기능 테스트 중에 "내 스트릭에 친구 기록이 섞여 보이는" 것 같은 헷갈리는 버그가 생길 수 있어요.

RLS(행 단위 접근 제어)나 RPC 함수가 처음이면 살짝 낯설 수 있는데, 핵심 원칙만 기억하면 돼요: **"테이블을 통째로 열지 말고, 필요한 정보만 돌려주는 함수를 만들어서 그 함수로만 접근하게 하자."** 이번 마이그레이션에 있는 두 함수(`get_friend_streak_activity`, `get_friend_focus_status`)가 그 원칙을 따른 예시예요.
