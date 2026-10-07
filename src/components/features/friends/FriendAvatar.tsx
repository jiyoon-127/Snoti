import { UserIcon } from "@/components/ui/icons";

export function FriendAvatar({
  colorClass,
  size = "h-11 w-11",
}: {
  colorClass: string;
  size?: string;
}) {
  return (
    <span
      className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full ${colorClass} text-white`}
    >
      <UserIcon className="h-[70%] w-[70%]" />
    </span>
  );
}
