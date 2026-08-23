import { FriendAvatar } from "@/components/features/friends/FriendAvatar";
import { FlameIcon, HeartIcon } from "@/components/ui/icons";
import type { Friend } from "@/lib/supabase/friends";

export function FriendRow({
  friend,
  onCheer,
}: {
  friend: Friend;
  onCheer: (id: string) => void;
}) {
  return (
    <div className="flex items-center gap-3 py-3">
      <FriendAvatar initials={friend.initials} colorClass={friend.avatarColor} />
      <div className="flex-1">
        <p className="text-base font-bold text-slate-900 dark:text-slate-50">{friend.name}</p>
        <p className="flex items-center gap-1 text-sm text-slate-400 dark:text-slate-500">
          <FlameIcon className="h-3.5 w-3.5 text-orange-400" />
          {friend.streakDays}일 · {friend.status}
        </p>
      </div>

      {friend.hasCheered ? (
        <span aria-label="오늘 이미 응원함" className="text-rose-400">
          <HeartIcon filled className="h-5 w-5" />
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onCheer(friend.id)}
          className="rounded-full bg-sky-50 dark:bg-sky-500/10 px-3 py-1.5 text-sm font-bold text-sky-600 dark:text-sky-400"
        >
          응원
        </button>
      )}
    </div>
  );
}
