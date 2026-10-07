"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChartIcon,
  GraduationCapIcon,
  HomeIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import { loadUnreadFriendNotificationCount } from "@/lib/supabase/notifications";
import type { ComponentType, SVGProps } from "react";

type Tab = {
  key: string;
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  isActive: (pathname: string) => boolean;
};

// "친구" 탭 배지는 친구 요청/수락/응원 알림만 센다(daily_reminder 같은 친구와 무관한 알림은
// 빼고) — loadUnreadFriendNotificationCount 참고.
const BADGE_TAB_KEY = "friends";
const UNREAD_POLL_INTERVAL_MS = 30_000;

const TABS: Tab[] = [
  {
    key: "friends",
    label: "친구",
    href: "/friends",
    icon: UsersIcon,
    isActive: (p) => p.startsWith("/friends"),
  },
  {
    key: "home",
    label: "홈",
    href: "/home",
    icon: HomeIcon,
    isActive: (p) => p.startsWith("/home") || p.startsWith("/focus"),
  },
  {
    key: "semester",
    label: "학기",
    href: "/semester",
    icon: GraduationCapIcon,
    // /semester/report, /semester/streak-record는 "리포트" 탭 쪽으로 넘겨줘야 해서 제외한다
    // (안 그러면 두 탭이 동시에 활성화된 것처럼 보임).
    isActive: (p) =>
      p.startsWith("/semester") &&
      !p.startsWith("/semester/report") &&
      !p.startsWith("/semester/streak-record"),
  },
  {
    key: "report",
    label: "리포트",
    href: "/report",
    icon: BarChartIcon,
    isActive: (p) =>
      p.startsWith("/report") ||
      p.startsWith("/semester/report") ||
      p.startsWith("/semester/streak-record"),
  },
];

export function BottomNav() {
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function refresh() {
      try {
        const supabase = createClient();
        const count = await loadUnreadFriendNotificationCount(supabase);
        if (!cancelled) setUnreadCount(count);
      } catch {
        // 배지는 부가 정보라 실패해도 조용히 무시 (다음 폴링에서 다시 시도)
      }
    }

    refresh();
    const intervalId = setInterval(refresh, UNREAD_POLL_INTERVAL_MS);
    window.addEventListener("focus", refresh);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return (
    <nav className="flex items-center justify-around border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-2">
      {TABS.map((tab) => {
        const active = tab.isActive(pathname);
        const Icon = tab.icon;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={`flex flex-col items-center gap-1 px-4 py-1.5 ${
              active ? "text-sky-500 dark:text-sky-400" : "text-slate-400 dark:text-slate-500"
            }`}
          >
            <span className="relative">
              <Icon className="h-6 w-6" />
              {tab.key === BADGE_TAB_KEY && unreadCount > 0 && (
                <span
                  className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white"
                  aria-label={`읽지 않은 알림 ${unreadCount}개`}
                >
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </span>
            <span className={`text-xs ${active ? "font-bold" : ""}`}>
              {tab.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
