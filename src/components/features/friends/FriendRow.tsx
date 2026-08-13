import { FriendAvatar } from "@/components/features/friends/FriendAvatar";
import { FlameIcon, HeartIcon, StarIcon } from "@/components/ui/icons";
import type { Friend } from "@/components/features/friends/mockFriends";

export function FriendRow({
  friend,
  onToggleCheer,
}: {
  friend: Friend;
  onToggleCheer: (id: string) => void;
}) {
  return (
    <div className="flex items-center gap-3 py-3">
      <FriendAvatar initials={friend.initials} colorClass={friend.avatarColor} />
      <div className="flex-1">
        <p className="flex items-center gap-1 text-base font-bold text-slate-900">
          {friend.name}
          {friend.isStarred && (
            <StarIcon className="h-3.5 w-3.5 text-amber-400" />
          )}
        </p>
        <p className="flex items-center gap-1 text-sm text-slate-400">
          <FlameIcon className="h-3.5 w-3.5 text-orange-400" />
          {friend.streakDays}일 · {friend.status}
        </p>
      </div>

      {friend.hasCheered ? (
        <button
          type="button"
          onClick={() => onToggleCheer(friend.id)}
          aria-label="응원 취소"
          className="text-rose-400"
        >
          <HeartIcon filled className="h-5 w-5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onToggleCheer(friend.id)}
          className="rounded-full bg-sky-50 px-3 py-1.5 text-sm font-bold text-sky-600"
        >
          응원
        </button>
      )}
    </div>
  );
}
