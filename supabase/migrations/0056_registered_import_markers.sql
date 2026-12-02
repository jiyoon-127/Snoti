-- 가져온 캘린더 일정을 "과제로 등록"하면 예전엔 그 일정을 공부(tone study)로 바꿨다 — 하루 종일(0시~다음 날 0시)
-- 일정이 24시간짜리 공부가 되어 리포트("남은 계획 24h")·공부 시작 알림(밤 12시)·자동 공부 계획(이미 공부가 있다고
-- 보고 새로 안 잡음)이 꼬였다. 이제 등록된 가져온 일정은 "과제로 등록된 마감 표시"로만 남고 화면에서 숨는다
-- (scheduleBlocks.ts isRegisteredImportMarker). 이미 공부로 바뀐 것도 같은 상태로 되돌린다.
-- 완료·미완료로 기록한 것은 공부 기록일 수 있어 건드리지 않는다.
update public.schedule_blocks
set tone = 'personal'
where calendar_import_id is not null
  and assignment_id is not null
  and tone = 'study'
  and status = 'scheduled';
