-- Snoti 초기 스키마
-- 이번 라운드에서 실제로 앱 코드가 사용하는 테이블: profiles, courses, assignments
-- 나머지(schedule_blocks, streaks, friendships)는 다음 라운드를 위해 미리 만들어두는 테이블

-- 1) 사용자 프로필 (auth.users 1:1 확장)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '하루',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are visible to their owner"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles are editable by their owner"
  on public.profiles for update
  using (auth.uid() = id);

-- 신규 auth.users 생성 시 profiles 행을 자동으로 만들어준다 (Supabase 표준 패턴)
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2) 과목 (강의계획서 업로드 → AI 분석 → 검토 확정 결과)
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  professor text,
  midterm_date date,
  final_date date,
  grade_weight_midterm numeric not null default 0,
  grade_weight_final numeric not null default 0,
  grade_weight_assignment numeric not null default 0,
  weights_needs_review boolean not null default false,
  source_file_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index courses_user_id_idx on public.courses (user_id);

alter table public.courses enable row level security;

create policy "courses are visible to their owner"
  on public.courses for select
  using (auth.uid() = user_id);

create policy "courses are insertable by their owner"
  on public.courses for insert
  with check (auth.uid() = user_id);

create policy "courses are editable by their owner"
  on public.courses for update
  using (auth.uid() = user_id);

create policy "courses are deletable by their owner"
  on public.courses for delete
  using (auth.uid() = user_id);

-- 3) 과제 (과목별 평가 요소 — 과제·퀴즈·발표 등)
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  title text not null,
  due_date date,
  created_at timestamptz not null default now()
);

create index assignments_course_id_idx on public.assignments (course_id);

alter table public.assignments enable row level security;

create policy "assignments are visible to the course owner"
  on public.assignments for select
  using (
    exists (
      select 1 from public.courses
      where courses.id = assignments.course_id
        and courses.user_id = auth.uid()
    )
  );

create policy "assignments are insertable by the course owner"
  on public.assignments for insert
  with check (
    exists (
      select 1 from public.courses
      where courses.id = assignments.course_id
        and courses.user_id = auth.uid()
    )
  );

create policy "assignments are deletable by the course owner"
  on public.assignments for delete
  using (
    exists (
      select 1 from public.courses
      where courses.id = assignments.course_id
        and courses.user_id = auth.uid()
    )
  );

-- 4) 일정 블록 (수업/AI 학습 블록/개인 일정) — 스키마만 준비, 앱 코드는 다음 라운드에서 연결
create table public.schedule_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid references public.courses (id) on delete set null,
  title text not null,
  tone text not null check (tone in ('class', 'study', 'personal', 'routine')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_ai_placed boolean not null default false,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'incomplete')),
  estimated_minutes integer,
  actual_minutes integer,
  created_at timestamptz not null default now()
);

create index schedule_blocks_user_id_idx on public.schedule_blocks (user_id);

alter table public.schedule_blocks enable row level security;

create policy "schedule_blocks are visible to their owner"
  on public.schedule_blocks for select
  using (auth.uid() = user_id);

create policy "schedule_blocks are insertable by their owner"
  on public.schedule_blocks for insert
  with check (auth.uid() = user_id);

create policy "schedule_blocks are editable by their owner"
  on public.schedule_blocks for update
  using (auth.uid() = user_id);

create policy "schedule_blocks are deletable by their owner"
  on public.schedule_blocks for delete
  using (auth.uid() = user_id);

-- 5) 스트릭 활동 로그 — 하루 1행, 존재 여부로 "그날 학습했는지"를 판단
create table public.streak_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id, activity_date)
);

alter table public.streak_activity enable row level security;

create policy "streak_activity is visible to its owner"
  on public.streak_activity for select
  using (auth.uid() = user_id);

create policy "streak_activity is insertable by its owner"
  on public.streak_activity for insert
  with check (auth.uid() = user_id);

-- 6) 친구 관계 — 스키마만 준비
create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  friend_user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'accepted' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  unique (user_id, friend_user_id)
);

alter table public.friendships enable row level security;

create policy "friendships are visible to either side"
  on public.friendships for select
  using (auth.uid() = user_id or auth.uid() = friend_user_id);

create policy "friendships are insertable by their requester"
  on public.friendships for insert
  with check (auth.uid() = user_id);
