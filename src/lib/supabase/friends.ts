import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { calculateStreakDays } from "@/lib/supabase/streak";
import { todayDateOnly } from "@/lib/scheduling/format";

type TypedClient = SupabaseClient<Database>;

const STREAK_LOOKBACK_DAYS = 60;
// 회원가입 화면·설정 화면에서 고를 수 있는 "프로필 색" 선택지.
export const AVATAR_COLORS = [
  "bg-violet-500",
  "bg-emerald-500",
  "bg-rose-500",
  "bg-sky-500",
  "bg-amber-500",
];
// 한 번도 색을 고른 적 없으면(profiles.avatar_color가 null) 이 회색을 기본값으로 쓴다.
export const DEFAULT_AVATAR_COLOR = "bg-slate-400";

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export type IncomingRequest = {
  friendshipId: string;
  requesterId: string;
  requesterName: string;
};

export type CheerReaction = "fire" | "heart" | "tongue" | "like" | "sad";

export type Friend = {
  id: string;
  name: string;
  avatarColor: string;
  streakDays: number;
  status: string;
  // 오늘 이 친구에게 내가 보낸 반응 — 안 보냈으면 null("응원" 버튼), 보냈으면 그 반응 아이콘만 보여준다.
  cheeredReaction: CheerReaction | null;
};

export type FriendListResult = {
  friends: Friend[];
  liveFocus: { friend: Friend; startedAt: string } | null;
  cheeredByToday: { name: string; reaction: CheerReaction }[]; // 오늘 나를 응원한 친구들 (배너 표시용)
};

async function requireUser(supabase: TypedClient) {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("로그인 상태를 확인할 수 없어요. 새로고침 후 다시 시도해주세요.");
  }

  return user;
}

// 친구 코드로 상대방 사용자 id를 찾는다. 못 찾으면 null.
export async function findUserIdByFriendCode(
  supabase: TypedClient,
  code: string
): Promise<string | null> {
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("friend_code", trimmed)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data?.id ?? null;
}

// 친구 요청 보내기. 이미 친구이거나 요청 중이면 unique 제약에 걸리는데, 그 에러를 안내 문구로 바꿔서 던진다.
export async function sendFriendRequest(
  supabase: TypedClient,
  friendUserId: string
): Promise<void> {
  const user = await requireUser(supabase);

  if (user.id === friendUserId) {
    throw new Error("본인은 추가할 수 없어요.");
  }

  const { error } = await supabase
    .from("friendships")
    .insert({ user_id: user.id, friend_user_id: friendUserId, status: "pending" });

  if (error) {
    if (error.code === "23505") {
      throw new Error("이미 친구이거나 요청을 보낸 상태예요.");
    }
    throw new Error(error.message);
  }
}

// 내가 받은(아직 응답 안 한) 친구 요청 목록.
export async function loadIncomingRequests(
  supabase: TypedClient
): Promise<IncomingRequest[]> {
  const user = await requireUser(supabase);

  const { data: requests, error } = await supabase
    .from("friendships")
    .select("id, user_id")
    .eq("friend_user_id", user.id)
    .eq("status", "pending");

  if (error) {
    throw new Error(error.message);
  }
  if (!requests || requests.length === 0) return [];

  const requesterIds = requests.map((request) => request.user_id);
  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, display_name")
    .in("id", requesterIds);

  if (profilesError) {
    throw new Error(profilesError.message);
  }

  const nameById = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));

  return requests.map((request) => ({
    friendshipId: request.id,
    requesterId: request.user_id,
    requesterName: nameById.get(request.user_id) ?? "알 수 없음",
  }));
}

// 친구 탭에 들어오면 friend_request/friend_accepted/cheer 알림을 전부 읽음 처리하므로
// (markFriendNotificationsRead), 수락/거절 시점엔 친구 요청 알림이 이미 읽음 상태다 —
// 여기서 따로 알림을 또 읽음 처리할 필요가 없다.
export async function acceptFriendRequest(
  supabase: TypedClient,
  friendshipId: string
): Promise<void> {
  const { error } = await supabase
    .from("friendships")
    .update({ status: "accepted" })
    .eq("id", friendshipId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function rejectFriendRequest(
  supabase: TypedClient,
  friendshipId: string
): Promise<void> {
  const { error } = await supabase.from("friendships").delete().eq("id", friendshipId);

  if (error) {
    throw new Error(error.message);
  }
}

// 친구 삭제 — 누가 요청을 보냈든(user_id/friend_user_id 어느 쪽이든) 그 친구 관계를 지운다.
// 양쪽 모두 지울 수 있는 정책이 이미 있다(0005). 삭제에는 알림 트리거가 없어서 상대에게 알림은 가지 않고,
// 서로의 목록에서 사라지며 스트릭·집중 상태 공유도 끝난다(공유 함수들이 accepted 관계만 본다).
export async function removeFriend(supabase: TypedClient, friendId: string): Promise<void> {
  const user = await requireUser(supabase);

  const { data, error } = await supabase
    .from("friendships")
    .delete()
    .or(
      `and(user_id.eq.${user.id},friend_user_id.eq.${friendId}),and(user_id.eq.${friendId},friend_user_id.eq.${user.id})`
    )
    .select("id");

  if (error) {
    throw new Error(error.message);
  }
  if (!data || data.length === 0) {
    throw new Error("친구를 삭제하지 못했어요. 새로고침 후 다시 시도해주세요.");
  }
}

// 친구 목록 + 실제 스트릭 + "지금 집중 중" 여부까지 한 번에 계산해서 돌려준다.
// schedule_blocks/streak_activity 테이블을 직접 열람하지 않고, RPC 두 개(get_friend_streak_activity,
// get_friend_focus_status)로만 친구 정보를 가져온다 — 과목명 등 세부 내용은 그 함수들이 애초에 select하지 않는다.
export async function loadFriends(supabase: TypedClient): Promise<FriendListResult> {
  const user = await requireUser(supabase);

  const { data: accepted, error: friendshipsError } = await supabase
    .from("friendships")
    .select("user_id, friend_user_id")
    .eq("status", "accepted")
    .or(`user_id.eq.${user.id},friend_user_id.eq.${user.id}`);

  if (friendshipsError) {
    throw new Error(friendshipsError.message);
  }

  const friendIds = (accepted ?? []).map((row) =>
    row.user_id === user.id ? row.friend_user_id : row.user_id
  );

  if (friendIds.length === 0) {
    return { friends: [], liveFocus: null, cheeredByToday: [] };
  }

  const today = todayDateOnly();
  const sinceDate = addDaysIso(today, -STREAK_LOOKBACK_DAYS);

  const [profilesResult, streakResult, focusResult, cheerResult, receivedCheerResult] = await Promise.all([
    supabase.from("profiles").select("id, display_name, avatar_color").in("id", friendIds),
    supabase.rpc("get_friend_streak_activity", { friend_ids: friendIds, since_date: sinceDate }),
    supabase.rpc("get_friend_focus_status", { friend_ids: friendIds }),
    supabase
      .from("cheers")
      .select("to_user_id, reaction")
      .eq("from_user_id", user.id)
      .in("to_user_id", friendIds)
      .gte("created_at", `${today}T00:00:00+09:00`),
    supabase
      .from("cheers")
      .select("from_user_id, reaction")
      .eq("to_user_id", user.id)
      .in("from_user_id", friendIds)
      .gte("created_at", `${today}T00:00:00+09:00`),
  ]);

  if (profilesResult.error) throw new Error(profilesResult.error.message);
  if (streakResult.error) throw new Error(streakResult.error.message);
  if (focusResult.error) throw new Error(focusResult.error.message);
  if (cheerResult.error) throw new Error(cheerResult.error.message);
  if (receivedCheerResult.error) throw new Error(receivedCheerResult.error.message);

  const nameById = new Map(
    (profilesResult.data ?? []).map((profile) => [profile.id, profile.display_name])
  );
  const avatarColorById = new Map(
    (profilesResult.data ?? []).map((profile) => [profile.id, profile.avatar_color])
  );

  const cheeredByToday = (receivedCheerResult.data ?? []).map((row) => ({
    name: nameById.get(row.from_user_id) ?? "알 수 없음",
    reaction: row.reaction,
  }));

  const activityByFriend = new Map<string, Set<string>>();
  for (const row of streakResult.data ?? []) {
    const set = activityByFriend.get(row.user_id) ?? new Set<string>();
    set.add(row.activity_date);
    activityByFriend.set(row.user_id, set);
  }

  const focusStartedAtByFriend = new Map(
    (focusResult.data ?? []).map((row) => [row.user_id, row.started_at])
  );
  const reactionByFriendId = new Map(
    (cheerResult.data ?? []).map((row) => [row.to_user_id, row.reaction])
  );

  let liveFocus: FriendListResult["liveFocus"] = null;

  const friends: Friend[] = friendIds.map((friendId) => {
    const { currentStreakDays, last7Days } = calculateStreakDays(
      activityByFriend.get(friendId) ?? new Set(),
      today
    );
    const isFocusingNow = focusStartedAtByFriend.has(friendId);
    const todayActive = last7Days.at(-1)?.active ?? false;
    const name = nameById.get(friendId) ?? "알 수 없음";

    const friend: Friend = {
      id: friendId,
      name,
      avatarColor: avatarColorById.get(friendId) ?? DEFAULT_AVATAR_COLOR,
      streakDays: currentStreakDays,
      status: isFocusingNow ? "지금 집중 중" : todayActive ? "오늘 완료" : "아직 시작 전",
      cheeredReaction: reactionByFriendId.get(friendId) ?? null,
    };

    if (isFocusingNow && !liveFocus) {
      const startedAt = focusStartedAtByFriend.get(friendId);
      if (startedAt) {
        liveFocus = { friend, startedAt };
      }
    }

    return friend;
  });

  return { friends, liveFocus, cheeredByToday };
}

export async function sendCheer(
  supabase: TypedClient,
  toUserId: string,
  reaction: CheerReaction
): Promise<void> {
  const user = await requireUser(supabase);

  const { error } = await supabase
    .from("cheers")
    .insert({ from_user_id: user.id, to_user_id: toUserId, reaction });

  if (error) {
    throw new Error(error.message);
  }
}
