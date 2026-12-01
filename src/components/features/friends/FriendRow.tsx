"use client";

import { useState } from "react";
import { FriendAvatar } from "@/components/features/friends/FriendAvatar";
import { FlameIcon } from "@/components/ui/icons";
import type { Friend, CheerReaction } from "@/lib/supabase/friends";

const REACTIONS: { key: CheerReaction; emoji: string; label: string }[] = [
  { key: "fire", emoji: "🔥", label: "불" },
  { key: "heart", emoji: "❤️", label: "하트" },
  { key: "like", emoji: "👍", label: "좋아요" },
  { key: "sad", emoji: "😔", label: "슬퍼요" },
  { key: "tongue", emoji: "😝", label: "메롱" },
];

function emojiFor(reaction: CheerReaction): string {
  return REACTIONS.find((item) => item.key === reaction)?.emoji ?? "🔥";
}

export function FriendRow({
  friend,
  onCheer,
  onRemove,
}: {
  friend: Friend;
  onCheer: (id: string, reaction: CheerReaction) => void;
  // "⋯ → 친구 삭제"를 누르면 부른다 — 확인 창은 친구 화면이 띄운다.
  onRemove: (friend: Friend) => void;
}) {
  // "응원" 버튼 하나만 있으면 불만 보낼 수 있었는데, 어떤 반응인지 골라서 보낼 수 있게 해달라는
  // 피드백으로 버튼을 누르면 5가지 반응이 뜨는 작은 팝업으로 바꿨다.
  const [pickerOpen, setPickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  function handlePick(reaction: CheerReaction) {
    onCheer(friend.id, reaction);
    setPickerOpen(false);
  }

  return (
    <div className="relative flex items-center gap-3 py-3">
      <FriendAvatar colorClass={friend.avatarColor} />
      <div className="flex-1">
        <p className="text-base font-bold text-slate-900 dark:text-slate-50">{friend.name}</p>
        <p className="flex items-center gap-1 text-sm text-slate-400 dark:text-slate-500">
          <FlameIcon className="h-3.5 w-3.5 text-orange-400" />
          {friend.streakDays}일 · {friend.status}
        </p>
      </div>

      {friend.cheeredReaction ? (
        <span aria-label="오늘 이미 응원함" className="text-xl leading-none">
          {emojiFor(friend.cheeredReaction)}
        </span>
      ) : (
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((current) => !current)}
            aria-expanded={pickerOpen}
            className="rounded-full bg-sky-50 dark:bg-sky-500/10 px-3 py-1.5 text-sm font-bold text-sky-600 dark:text-sky-400"
          >
            응원
          </button>
          {pickerOpen && (
            <>
              {/* 팝업 바깥을 누르면 닫히게 하는 전체화면 투명 레이어 */}
              <div className="fixed inset-0 z-10" onClick={() => setPickerOpen(false)} />
              <div className="absolute right-0 top-full z-20 mt-1.5 flex gap-1 rounded-full border border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-lg">
                {REACTIONS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handlePick(item.key)}
                    aria-label={item.label}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {item.emoji}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((current) => !current)}
          aria-expanded={menuOpen}
          aria-label={`${friend.name} 더보기`}
          className="flex h-8 w-6 items-center justify-center text-lg leading-none text-slate-300 dark:text-slate-600"
        >
          ⋯
        </button>
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
            <div className="absolute right-0 top-full z-20 mt-1 rounded-xl border border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onRemove(friend);
                }}
                className="whitespace-nowrap px-4 py-2 text-sm font-semibold text-rose-600 dark:text-rose-400"
              >
                친구 삭제
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
