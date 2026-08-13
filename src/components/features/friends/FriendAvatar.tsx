export function FriendAvatar({
  initials,
  colorClass,
  size = "h-11 w-11",
}: {
  initials: string;
  colorClass: string;
  size?: string;
}) {
  return (
    <span
      className={`flex ${size} shrink-0 items-center justify-center rounded-full ${colorClass} text-sm font-bold text-white`}
    >
      {initials}
    </span>
  );
}
