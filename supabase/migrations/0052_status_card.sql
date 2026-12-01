-- 안드로이드 "알림창에 오늘 일정 띄우기" — 알림창에 알림 하나를 계속 두고 지금 일정·다음 일정·오늘 마감
-- 과제를 시간에 맞춰 바꿔 보여준다(같은 tag로 다시 보내면 새 알림이 쌓이지 않고 내용만 바뀐다).
-- 위젯을 만들 수 없는 웹앱이라 그 대신이다. 기기(구독)마다 켜고 끈다 — 같은 계정이라도 컴퓨터·아이폰에는 안 간다.
-- status_card_last: 마지막으로 보낸 내용. 5분마다 계산해서 이 값과 다를 때만 다시 보낸다.
-- push_subscriptions의 기존 RLS(본인 것만)를 그대로 따른다.
alter table public.push_subscriptions
  add column status_card_enabled boolean not null default false,
  add column status_card_last text;
