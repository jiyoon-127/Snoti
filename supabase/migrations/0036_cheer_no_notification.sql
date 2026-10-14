-- 응원(cheer)은 더 이상 알림함/푸시로 가지 않고, 친구 탭 화면에서만(오늘 응원받은 친구
-- 배너로) 보여준다 — 친구 탭 배지 숫자가 응원 때문에 계속 올라가고, 알림함에도 쌓이는 게
-- 과하다는 피드백. cheers 테이블 자체(누가 누구에게 응원을 보냈는지 기록)는 그대로 남아있고,
-- 그걸 읽어서 보여주는 친구 탭 쪽(loadFriends)도 안 바뀐다 — notifications 테이블에 더 이상
-- 쌓이지 않게 하는 것만 바꾼다.
drop trigger if exists on_cheer_insert on public.cheers;
drop function if exists public.notify_cheer();

delete from public.notifications where type = 'cheer';

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('friend_request', 'friend_accepted', 'daily_reminder', 'today_summary'));
