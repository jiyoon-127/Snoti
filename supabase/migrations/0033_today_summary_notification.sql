-- 홈 화면 위젯을 만들 수 없는 대신("아이폰은 PWA 위젯 자체를 지원 안 함), 아침에 "오늘 과제
-- 2개, 시험 1개, 수업 3개 있어요" 처럼 당일 일정을 요약해서 푸시로 보내는 기능을 추가한다.
-- 기존 daily_reminder("오늘 아직 집중 안 했어요")와 달리 내용이 사람/날짜마다 달라서 payload에
-- 개수를 담아 보내고, 알림 문구는 그 payload로 그때그때 만든다.
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('friend_request', 'friend_accepted', 'cheer', 'daily_reminder', 'today_summary'));
