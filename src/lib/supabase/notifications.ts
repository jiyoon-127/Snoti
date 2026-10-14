import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { NotificationType, TodaySummaryPayload, CheerPayload } from "@/lib/notifications/messageFor";

type TypedClient = SupabaseClient<Database>;

const NOTIFICATIONS_LIMIT = 50;

export type AppNotification = {
  id: string;
  type: NotificationType;
  actorName: string | null;
  isRead: boolean;
  createdAt: string;
  // today_summary·cheer일 때만 값이 있다 — 다른 타입은 고정 문구라 필요 없다.
  payload: TodaySummaryPayload | CheerPayload | null;
};

// notifications.actor_user_id는 auth.users를 참조하고 profiles는 아니라서, PostgREST가
// 자동으로 조인해주지 않는다 — actor_user_id들을 모아서 profiles를 따로 조회해 이름만 붙여준다.
export async function loadNotifications(supabase: TypedClient): Promise<AppNotification[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, actor_user_id, is_read, created_at, payload")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(NOTIFICATIONS_LIMIT);

  if (error) {
    throw new Error(error.message);
  }

  const rows = data ?? [];
  const actorIds = [
    ...new Set(rows.map((row) => row.actor_user_id).filter((id): id is string => id !== null)),
  ];

  const namesByActorId = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: profileRows, error: profilesError } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", actorIds);

    if (profilesError) {
      throw new Error(profilesError.message);
    }

    for (const row of profileRows ?? []) {
      namesByActorId.set(row.id, row.display_name);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    actorName: row.actor_user_id ? (namesByActorId.get(row.actor_user_id) ?? null) : null,
    isRead: row.is_read,
    createdAt: row.created_at,
    payload:
      row.type === "today_summary"
        ? (row.payload as unknown as TodaySummaryPayload)
        : row.type === "cheer"
          ? (row.payload as unknown as CheerPayload)
          : null,
  }));
}

export async function loadUnreadCount(supabase: TypedClient): Promise<number> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  if (error) {
    throw new Error(error.message);
  }

  return count ?? 0;
}

// "친구" 탭 배지 전용 — daily_reminder(오늘 집중 안 했어요 등 친구와 무관한 알림)는 빼고,
// 친구 요청/수락/응원만 센다. 홈 화면 종 아이콘(전체 안 읽은 알림)과는 의도적으로 다른 숫자다.
const FRIEND_NOTIFICATION_TYPES: NotificationType[] = ["friend_request", "friend_accepted", "cheer"];

export async function loadUnreadFriendNotificationCount(supabase: TypedClient): Promise<number> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false)
    .in("type", FRIEND_NOTIFICATION_TYPES);

  if (error) {
    throw new Error(error.message);
  }

  return count ?? 0;
}

// "홈" 탭 배지 전용 — 친구 관련 알림(FRIEND_NOTIFICATION_TYPES)이 아닌 나머지(daily_reminder,
// today_summary 등 "메인 알림")만 센다. 친구 알림은 친구 탭 배지가 따로 세고 있어서, 여기서
// 또 세면 같은 알림이 두 탭에 중복으로 표시된다.
export async function loadUnreadGeneralNotificationCount(supabase: TypedClient): Promise<number> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false)
    .not("type", "in", `(${FRIEND_NOTIFICATION_TYPES.join(",")})`);

  if (error) {
    throw new Error(error.message);
  }

  return count ?? 0;
}

export async function markAllRead(supabase: TypedClient): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  if (error) {
    throw new Error(error.message);
  }
}

export async function markRead(supabase: TypedClient, id: string): Promise<void> {
  const { error } = await supabase.from("notifications").update({ is_read: true }).eq("id", id);

  if (error) {
    throw new Error(error.message);
  }
}

// "친구" 탭(/friends)을 열면 그 탭 배지가 세는 알림(FRIEND_NOTIFICATION_TYPES)을 전부 읽음
// 처리한다. 예전엔 friend_request만, 그것도 수락/거절 버튼을 눌러야만 읽음 처리됐는데,
// friend_accepted("내 요청을 수락했어요")·cheer("응원을 보냈어요") 알림은 그 경로로는 전혀
// 지워지지 않아서 친구 탭만 들어가서는 배지가 영영 안 사라지는 문제가 있었다 — 알림함(/notifications)
// 에 따로 들어가서 눌러야만 지워졌다. 받은 친구 요청 자체는 이 함수와 무관하게 friendships 테이블을
// 직접 보고 계속 표시된다(loadIncomingRequests) — "읽음"은 "봤다"는 뜻이지 "처리했다"는 뜻이 아니다.
export async function markFriendNotificationsRead(supabase: TypedClient): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return;

  await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", user.id)
    .eq("is_read", false)
    .in("type", FRIEND_NOTIFICATION_TYPES);
}

// 알림을 읽음 처리한 쪽(여기, 또는 /notifications)과 배지를 보여주는 쪽(BottomNav)이 서로 다른
// 컴포넌트라서, 그냥 state만 바꿔서는 BottomNav가 바로 안 바뀐다(최대 30초 폴링 주기까지 기다려야
// 했음 — "분명 읽었는데 배지가 안 사라진다"는 피드백의 또 다른 원인). 커스텀 이벤트로 "지금 막
// 바뀌었으니 다시 세어봐"라고 즉시 알려준다.
export const NOTIFICATIONS_CHANGED_EVENT = "snoti:notifications-changed";

export function notifyNotificationsChanged(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}
