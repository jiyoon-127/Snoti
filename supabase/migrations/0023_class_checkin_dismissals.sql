-- "수업 끝났는데 새 과제 있었나요?" 체크인 카드에서 "없었어요"를 누른 기록. 수업 회차
-- (course_id + 그 회차가 끝난 시각)별로 남겨서, 홈 화면을 나갔다 들어와도 같은 회차에
-- 대해서는 다시 안 뜨게 한다. 한 과목에서 이 기록이 쌓이거나(계속 "없었어요"), 그 과목
-- 과제가 이미 캘린더 동기화로 채워지고 있으면(assignments.created_from_calendar_import_id)
-- 앱 쪽 로직(classCheckinDismissals.ts)이 그 과목은 아예 카드 자체를 안 띄운다.
create table public.class_checkin_dismissals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  class_ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (user_id, course_id, class_ends_at)
);

create index class_checkin_dismissals_user_course_idx
  on public.class_checkin_dismissals (user_id, course_id);

alter table public.class_checkin_dismissals enable row level security;

create policy "class_checkin_dismissals are visible to their owner"
  on public.class_checkin_dismissals for select
  using (auth.uid() = user_id);

create policy "class_checkin_dismissals are insertable by their owner"
  on public.class_checkin_dismissals for insert
  with check (auth.uid() = user_id);
