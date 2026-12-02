-- 과목이 어느 학기 것인지 — 예전엔 칸이 없어서 수강 기록이 과목 등록 시각으로 추측했다(개강 한참 전에 미리 등록한
-- 과목은 "학기 미지정"으로 빠졌다). 이제 과목을 만들 때 현재 학기를 저장하고, 과목 화면에서 드롭다운으로 바꿀 수 있다.
-- 학기를 지우면 과목은 남기고 학기만 비운다(학기 미지정).
alter table public.courses
  add column semester_id uuid references public.semesters (id) on delete set null;

-- 기존 과목 채우기 — 수강 기록이 써 온 추측 규칙과 같다(src/lib/supabase/transcript.ts semesterIdForCourse).
-- 1) 등록 시각이 그 사람의 학기 범위(개강 7일 전 ~ 종강일 끝, 한국 시간) 안이면 그 학기
update public.courses c
set semester_id = (
  select s.id
  from public.semesters s
  where s.user_id = c.user_id
    and c.created_at >= (s.start_date::timestamp at time zone 'Asia/Seoul') - interval '7 days'
    and c.created_at < ((s.end_date + 1)::timestamp at time zone 'Asia/Seoul')
  order by s.start_date
  limit 1
)
where c.semester_id is null;

-- 2) 어느 범위에도 안 들고 개강보다 먼저 등록했으면, 등록한 뒤 처음 시작하는 학기
update public.courses c
set semester_id = (
  select s.id
  from public.semesters s
  where s.user_id = c.user_id
    and (s.start_date::timestamp at time zone 'Asia/Seoul') - interval '7 days' > c.created_at
  order by s.start_date
  limit 1
)
where c.semester_id is null;
