"use client";

import { useEffect, useState } from "react";
import { ReportFriendsSwitch } from "@/components/features/report/ReportFriendsSwitch";
import { useRouter } from "next/navigation";
import { FriendRow } from "@/components/features/friends/FriendRow";
import { LiveFocusCard } from "@/components/features/friends/LiveFocusCard";
import { UserPlusIcon, FlameIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import { Spinner } from "@/components/ui/Spinner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { createClient } from "@/lib/supabase/client";
import { markFriendNotificationsRead, notifyNotificationsChanged } from "@/lib/supabase/notifications";
import { loadProfile } from "@/lib/supabase/profile";
import { loadStreakInfo, type StreakInfo } from "@/lib/supabase/streak";
import {
  findUserIdByFriendCode,
  sendFriendRequest,
  loadIncomingRequests,
  acceptFriendRequest,
  rejectFriendRequest,
  loadFriends,
  sendCheer,
  removeFriend,
  type Friend,
  type IncomingRequest,
  type FriendListResult,
  type CheerReaction,
} from "@/lib/supabase/friends";

// `/friends` — 친구 (ui_designs/15_friends.png)

const CHEER_EMOJI: Record<CheerReaction, string> = {
  fire: "🔥",
  heart: "❤️",
  like: "👍",
  sad: "😔",
  tongue: "😝",
};

function focusingMinutes(startedAt: string): number {
  return Math.max(1, Math.round((Date.now() - new Date(startedAt).getTime()) / 60000));
}

export default function FriendsPage() {
  const router = useRouter();

  const [myStreak, setMyStreak] = useState<StreakInfo | null>(null);
  const [friendCode, setFriendCode] = useState<string | null>(null);
  const [friendData, setFriendData] = useState<FriendListResult | null>(null);
  const [incomingRequests, setIncomingRequests] = useState<IncomingRequest[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [showAddPanel, setShowAddPanel] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [isSendingRequest, setIsSendingRequest] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [friendToRemove, setFriendToRemove] = useState<Friend | null>(null);

  async function refreshFriendData() {
    const supabase = createClient();
    const [friendResult, requestsResult] = await Promise.all([
      loadFriends(supabase),
      loadIncomingRequests(supabase),
    ]);
    setFriendData(friendResult);
    setIncomingRequests(requestsResult);
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        // 4개를 한꺼번에 병렬로 불러온다 — streak/profile을 먼저 불러온 뒤에야 friends/requests를
        // 불러오면(직렬) 왕복 시간이 두 배로 걸려서 화면이 그만큼 늦게 뜬다.
        const [streak, profile, friendResult, requestsResult] = await Promise.all([
          loadStreakInfo(supabase),
          loadProfile(supabase),
          loadFriends(supabase),
          loadIncomingRequests(supabase),
        ]);
        if (cancelled) return;
        setMyStreak(streak);
        setFriendCode(profile?.friendCode ?? null);
        setFriendData(friendResult);
        setIncomingRequests(requestsResult);

        // 이 탭에 들어온 것 자체가 "친구 관련 알림을 봤다"는 뜻이라, 배지를 바로 지운다.
        await markFriendNotificationsRead(supabase);
        notifyNotificationsChanged();
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCopyCode() {
    if (!friendCode) return;
    try {
      await navigator.clipboard.writeText(friendCode);
      setCopyNotice("복사했어요");
    } catch {
      setCopyNotice("복사에 실패했어요");
    }
    setTimeout(() => setCopyNotice(null), 1500);
  }

  async function handleSendRequest() {
    if (!codeInput.trim()) return;

    setIsSendingRequest(true);
    setRequestError(null);
    setRequestNotice(null);
    try {
      const supabase = createClient();
      const foundId = await findUserIdByFriendCode(supabase, codeInput);
      if (!foundId) {
        setRequestError("코드를 다시 확인해주세요.");
        return;
      }
      await sendFriendRequest(supabase, foundId);
      setRequestNotice("친구 요청을 보냈어요!");
      setCodeInput("");
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : "요청을 보내지 못했어요.");
    } finally {
      setIsSendingRequest(false);
    }
  }

  async function handleAccept(friendshipId: string) {
    try {
      const supabase = createClient();
      await acceptFriendRequest(supabase, friendshipId);
      await refreshFriendData();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "수락하지 못했어요.");
    }
  }

  async function handleReject(friendshipId: string) {
    try {
      const supabase = createClient();
      await rejectFriendRequest(supabase, friendshipId);
      setIncomingRequests((current) =>
        current.filter((request) => request.friendshipId !== friendshipId)
      );
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "거절하지 못했어요.");
    }
  }

  async function handleCheer(friendId: string, reaction: CheerReaction) {
    try {
      const supabase = createClient();
      await sendCheer(supabase, friendId, reaction);
      setFriendData((current) => {
        if (!current) return current;
        const friends = current.friends.map((friend) =>
          friend.id === friendId ? { ...friend, cheeredReaction: reaction } : friend
        );
        const liveFocus =
          current.liveFocus && current.liveFocus.friend.id === friendId
            ? { ...current.liveFocus, friend: { ...current.liveFocus.friend, cheeredReaction: reaction } }
            : current.liveFocus;
        return { ...current, friends, liveFocus };
      });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "응원을 보내지 못했어요.");
    }
  }

  async function handleRemoveFriend() {
    const target = friendToRemove;
    setFriendToRemove(null);
    if (!target) return;
    try {
      await removeFriend(createClient(), target.id);
      setFriendData((current) => {
        if (!current) return current;
        return {
          ...current,
          friends: current.friends.filter((friend) => friend.id !== target.id),
          liveFocus: current.liveFocus?.friend.id === target.id ? null : current.liveFocus,
        };
      });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "친구를 삭제하지 못했어요.");
    }
  }

  if (friendData === null && !loadError) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pt-6">
        <Logo className="h-10 w-auto" />
        <div className="text-right">
          {/* 친구는 리포트 탭 안의 '친구' 칸이라 제목도 리포트로 맞춘다(ReportFriendsSwitch 참고). */}
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">리포트</h1>
        </div>
      </div>
      <ReportFriendsSwitch active="friends" />

      {showAddPanel && (
        <div className="mx-6 mt-3 flex flex-col gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div>
            <p className="text-sm text-slate-400 dark:text-slate-500">내 친구 코드</p>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-base font-bold tracking-widest text-slate-900 dark:text-slate-50">
                {friendCode ?? "..."}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-500 dark:text-slate-400"
              >
                복사
              </button>
              {copyNotice && <span className="text-xs text-emerald-600 dark:text-emerald-400">{copyNotice}</span>}
            </div>
          </div>

          <div>
            <p className="text-sm text-slate-400 dark:text-slate-500">친구 코드로 추가하기</p>
            <div className="mt-1 flex items-center gap-2">
              <input
                value={codeInput}
                onChange={(event) => setCodeInput(event.target.value)}
                placeholder="6자리 코드"
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm uppercase outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={handleSendRequest}
                disabled={isSendingRequest || !codeInput.trim()}
                className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
              >
                {isSendingRequest ? "보내는 중..." : "요청 보내기"}
              </button>
            </div>
            {requestError && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{requestError}</p>}
            {requestNotice && <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">{requestNotice}</p>}
          </div>

          {incomingRequests.length > 0 && (
            <div>
              <p className="text-sm text-slate-400 dark:text-slate-500">받은 친구 요청</p>
              <div className="mt-1 flex flex-col gap-2">
                {incomingRequests.map((request) => (
                  <div
                    key={request.friendshipId}
                    className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2"
                  >
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {request.requesterName}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAccept(request.friendshipId)}
                        className="rounded-full bg-sky-500 px-3 py-1 text-xs font-bold text-white"
                      >
                        수락
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(request.friendshipId)}
                        className="rounded-full border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-semibold text-slate-500 dark:text-slate-400"
                      >
                        거절
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {myStreak && (
          <div className="flex items-center justify-between rounded-xl bg-emerald-50 dark:bg-emerald-500/10 p-4">
            <div>
              <p className="text-sm text-emerald-600 dark:text-emerald-400">내 상태</p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
                {myStreak.currentStreakDays}일 스트릭
                {myStreak.last7Days.at(-1)?.active ? " · 오늘 완료" : ""}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-white dark:bg-slate-900 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              공유 중
            </span>
          </div>
        )}

        {friendData && friendData.cheeredByToday.length > 0 && (
          <div className="mt-4 flex flex-col gap-1.5 rounded-xl bg-orange-50 dark:bg-orange-500/10 px-4 py-3 text-sm text-orange-600 dark:text-orange-400">
            {friendData.cheeredByToday.map((item, index) => (
              // 이름이 길거나 응원 보낸 사람이 많으면 콤마로 한 줄에 다 이어 붙였을 때 줄바꿈이
              // 어색하게 끊겨 보인다는 피드백 — 한 사람당 한 줄씩 세로로 보여준다.
              <div key={index} className="flex items-center gap-2">
                <FlameIcon filled className="h-4 w-4 shrink-0" />
                오늘 <span className="font-bold">{item.name}님</span>({CHEER_EMOJI[item.reaction]})이 응원을 보냈어요
              </div>
            ))}
          </div>
        )}

        {friendData?.liveFocus && (
          <div className="mt-4">
            <LiveFocusCard
              friend={friendData.liveFocus.friend}
              detail={`${focusingMinutes(friendData.liveFocus.startedAt)}분째 집중 중 · 과목명 비공개`}
              onJoin={() => router.push("/focus")}
            />
          </div>
        )}

        <p className="mt-6 text-sm font-semibold text-slate-500 dark:text-slate-400">친구 목록</p>
        {friendData && friendData.friends.length === 0 && (
          <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">
            아직 친구가 없어요. 오른쪽 아래 버튼으로 친구 코드를 공유해보세요.
          </p>
        )}
        <div className="mt-1 flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
          {friendData?.friends.map((friend) => (
            <FriendRow key={friend.id} friend={friend} onCheer={handleCheer} onRemove={setFriendToRemove} />
          ))}
        </div>
      </div>

      {friendToRemove && (
        <ConfirmDialog
          title={`${friendToRemove.name}님을 친구에서 삭제할까요?`}
          message={"서로의 친구 목록에서 사라지고 스트릭·집중 상태도 더 이상 공유되지 않아요.\n상대에게 알림은 가지 않아요. 다시 친구가 되려면 친구 코드로 요청하면 돼요."}
          confirmLabel="삭제"
          cancelLabel="아니요"
          onConfirm={handleRemoveFriend}
          onCancel={() => setFriendToRemove(null)}
        />
      )}

      <button
        type="button"
        onClick={() => setShowAddPanel((current) => !current)}
        aria-label={
          incomingRequests.length > 0 ? `친구 추가 (받은 요청 ${incomingRequests.length}건)` : "친구 추가"
        }
        className="fixed bottom-24 right-6 flex h-14 w-14 items-center justify-center rounded-full bg-white dark:bg-slate-700 text-sky-500 dark:text-sky-400 shadow-lg"
      >
        <UserPlusIcon className="h-6 w-6" />
        {/* 하단 탭의 안 읽은 알림 배지(주로 친구 요청)가 떠도, 그 목록이 이 "+" 패널 안에 접혀
            있어서 들어와도 뭐가 새로 왔는지 안 보인다는 피드백 — DM 미읽음 점처럼 여기에 바로
            표시해서 "눌러야 할 버튼"을 알려준다. */}
        {incomingRequests.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full bg-sky-500 ring-2 ring-white dark:ring-slate-800" />
        )}
      </button>
    </div>
  );
}
