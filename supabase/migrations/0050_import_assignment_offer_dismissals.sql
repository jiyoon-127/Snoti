-- 가져온 캘린더(KLMS 등) 일정 중 "과제로 등록할까요?"에 "아니에요"라고 답한 시각.
-- 예전엔 이 질문을 "지금 동기화"를 누른 그 화면에서만 한 번 보여줘서, 자동 동기화로 들어온 마감은 아무도
-- 묻지 않아 과제가 되지 않았고 마감 알림에서도 빠졌다. 이제 등록 안 한 후보를 설정 화면에 계속 보여주고
-- 아침 요약에서도 알려준다 — 그래서 "아니에요"를 계정에 남겨 다시 묻지 않게 한다.
-- schedule_blocks의 기존 RLS(본인 것만 수정)를 그대로 따른다.
alter table public.schedule_blocks
  add column assignment_offer_dismissed_at timestamptz;
