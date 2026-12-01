"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { loadUnreadFriendNotificationCount, NOTIFICATIONS_CHANGED_EVENT } from "@/lib/supabase/notifications";

// 리포트 탭 맨 위 '내 기록 | 친구' 전환 — 하단의 "친구" 탭을 캘린더 탭으로 바꾸면서 친구 화면을 리포트
// 안으로 옮겼다. 친구 화면은 주소(/friends)를 그대로 써서 알림에서 들어가는 길도 그대로다.
// 하단 리포트 탭의 빨간 점이 친구 알림이라, 어디를 눌러야 하는지 보이게 '친구' 칸에도 점을 찍는다.
const OPTIONS = [
  { key: "report", label: "내 기록", href: "/report" },
  { key: "friends", label: "친구", href: "/friends" },
] as const;

export function ReportFriendsSwitch({ active }: { active: (typeof OPTIONS)[number]["key"] }) {
  const [hasUnreadFriend, setHasUnreadFriend] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      loadUnreadFriendNotificationCount(createClient())
        .then((count) => {
          if (!cancelled) setHasUnreadFriend(count > 0);
        })
        .catch(() => {});
    };
    refresh();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh);
    };
  }, []);

  return (
    <div className="mx-4 mt-4 flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
      {OPTIONS.map((option) => {
        const isActive = option.key === active;
        return (
          <Link
            key={option.key}
            href={option.href}
            prefetch={false}
            aria-current={isActive ? "page" : undefined}
            className={`flex-1 rounded-lg py-2 text-center text-sm font-semibold ${
              isActive
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {option.label}
            {option.key === "friends" && hasUnreadFriend && !isActive && (
              <span aria-label="읽지 않은 친구 알림" className="ml-1 inline-block h-2 w-2 rounded-full bg-rose-500 align-middle" />
            )}
          </Link>
        );
      })}
    </div>
  );
}
