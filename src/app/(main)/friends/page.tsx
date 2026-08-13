"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FriendRow } from "@/components/features/friends/FriendRow";
import { LiveFocusCard } from "@/components/features/friends/LiveFocusCard";
import {
  FRIENDS,
  LIVE_FOCUS_FRIEND_ID,
  LIVE_FOCUS_DETAIL,
  SHARED_GOAL,
} from "@/components/features/friends/mockFriends";
import { UserPlusIcon } from "@/components/ui/icons";

// `/friends` — 친구 (ui_designs/15_friends.png)
const MY_STREAK_DAYS = 12;

export default function FriendsPage() {
  const router = useRouter();
  const [friends, setFriends] = useState(FRIENDS);
  const [showAddNotice, setShowAddNotice] = useState(false);

  const liveFriend = friends.find((friend) => friend.id === LIVE_FOCUS_FRIEND_ID);

  function toggleCheer(id: string) {
    setFriends((current) =>
      current.map((friend) =>
        friend.id === id ? { ...friend, hasCheered: !friend.hasCheered } : friend
      )
    );
  }

  function handleAddFriend() {
    setShowAddNotice(true);
    setTimeout(() => setShowAddNotice(false), 2000);
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-start justify-between px-6 pt-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">친구</h1>
          <p className="mt-1 text-sm text-slate-500">
            스트릭 · 완료율 · 같이 집중
          </p>
        </div>
        <button
          type="button"
          onClick={handleAddFriend}
          aria-label="친구 추가"
          className="text-sky-500"
        >
          <UserPlusIcon className="h-6 w-6" />
        </button>
      </div>
      {showAddNotice && (
        <p className="px-6 pt-2 text-right text-xs text-slate-400">
          친구 추가 기능은 준비 중이에요
        </p>
      )}

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="flex items-center justify-between rounded-2xl bg-emerald-50 p-4">
          <div>
            <p className="text-sm text-emerald-600">내 상태</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {MY_STREAK_DAYS}일 스트릭 · 오늘 완료
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-600">
            공유 중
          </span>
        </div>

        {liveFriend && (
          <div className="mt-4">
            <LiveFocusCard
              friend={liveFriend}
              detail={LIVE_FOCUS_DETAIL}
              onJoin={() => router.push("/focus")}
            />
          </div>
        )}

        <p className="mt-6 text-sm font-semibold text-slate-500">친구 목록</p>
        <div className="mt-1 flex flex-col divide-y divide-slate-100">
          {friends.map((friend) => (
            <FriendRow key={friend.id} friend={friend} onToggleCheer={toggleCheer} />
          ))}
        </div>

        <div className="mt-6 rounded-2xl bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-600">공동 목표</p>
          <p className="mt-1 text-lg font-bold text-slate-900">
            {SHARED_GOAL.title}
          </p>
          <p className="mt-1 text-sm text-amber-600">
            {SHARED_GOAL.withNames} · {SHARED_GOAL.daysLeftLabel}
          </p>
        </div>
      </div>
    </div>
  );
}
