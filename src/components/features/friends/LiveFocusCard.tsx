import { FriendAvatar } from "@/components/features/friends/FriendAvatar";
import type { Friend } from "@/lib/supabase/friends";

export function LiveFocusCard({
  friend,
  detail,
  onJoin,
}: {
  friend: Friend;
  detail: string;
  onJoin: () => void;
}) {
  return (
    <div className="rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-sky-600 dark:text-sky-400">
        <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
        지금 집중 중인 친구
        <span className="ml-auto text-xs font-normal text-sky-400">실시간</span>
      </p>
      <div className="mt-3 flex items-center gap-3">
        <FriendAvatar initials={friend.initials} colorClass={friend.avatarColor} />
        <div className="flex-1">
          <p className="text-base font-bold text-slate-900 dark:text-slate-50">{friend.name}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{detail}</p>
        </div>
        <button
          type="button"
          onClick={onJoin}
          className="rounded-full bg-sky-500 px-4 py-2 text-sm font-bold text-white"
        >
          같이
        </button>
      </div>
    </div>
  );
}
