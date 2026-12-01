"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChartIcon,
  CalendarIcon,
  GraduationCapIcon,
  HomeIcon,
} from "@/components/ui/icons";
import { createClient } from "@/lib/supabase/client";
import {
  loadUnreadFriendNotificationCount,
  loadUnreadGeneralNotificationCount,
  NOTIFICATIONS_CHANGED_EVENT,
} from "@/lib/supabase/notifications";
import type { ComponentType, SVGProps } from "react";

type Tab = {
  key: string;
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  isActive: (pathname: string) => boolean;
};

// "리포트" 탭 배지는 친구 요청/수락/응원 알림만(친구 화면이 리포트 안 '친구' 칸으로 들어갔다), "홈" 탭
// 배지는 그 외 나머지(daily_reminder, today_summary 같은 "메인 알림")만 센다 — 같은 알림이 두 탭에 같이
// 뜨지 않도록 서로 배타적이다.
const UNREAD_POLL_INTERVAL_MS = 30_000;

const TABS: Tab[] = [
  // 예전 "친구" 탭 자리 — 주 단위 캘린더는 구글 캘린더로 익숙한 방식이라 탭으로 바로 열게 했다(동료 피드백).
  // 친구는 리포트 탭 안 '내 기록 | 친구' 전환으로 옮겼다(ReportFriendsSwitch).
  {
    key: "calendar",
    label: "캘린더",
    href: "/home/calendar",
    icon: CalendarIcon,
    isActive: (p) => p.startsWith("/home/calendar"),
  },
  {
    key: "home",
    label: "홈",
    href: "/home",
    icon: HomeIcon,
    isActive: (p) => (p.startsWith("/home") && !p.startsWith("/home/calendar")) || p.startsWith("/focus"),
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
      p.startsWith("/friends") ||
      p.startsWith("/semester/report") ||
      p.startsWith("/semester/streak-record"),
  },
];

export function BottomNav() {
  const pathname = usePathname();
  const [friendUnreadCount, setFriendUnreadCount] = useState(0);
  const [generalUnreadCount, setGeneralUnreadCount] = useState(0);
  const badgeCountByTabKey: Record<string, number> = {
    report: friendUnreadCount,
    home: generalUnreadCount,
  };

  useEffect(() => {
    let cancelled = false;

    async function refresh() {
      try {
        const supabase = createClient();
        const [friendCount, generalCount] = await Promise.all([
          loadUnreadFriendNotificationCount(supabase),
          loadUnreadGeneralNotificationCount(supabase),
        ]);
        if (!cancelled) {
          setFriendUnreadCount(friendCount);
          setGeneralUnreadCount(generalCount);
        }
      } catch {
        // 배지는 부가 정보라 실패해도 조용히 무시 (다음 폴링에서 다시 시도)
      }
    }

    refresh();
    const intervalId = setInterval(refresh, UNREAD_POLL_INTERVAL_MS);
    window.addEventListener("focus", refresh);
    // 알림을 읽음 처리한 바로 그 화면에서(같은 탭, 새로고침 없이) 배지가 최대 30초까지
    // 묵은 숫자로 남아있던 문제 — 읽음 처리하는 쪽에서 이 이벤트를 쏘면 바로 다시 센다.
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh);
    };
  }, []);

  return (
    <nav className="flex items-center justify-around border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-2">
      {TABS.map((tab) => {
        const active = tab.isActive(pathname);
        const Icon = tab.icon;
        const badgeCount = badgeCountByTabKey[tab.key] ?? 0;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            data-tutorial={tab.key}
            // 미리 불러오기(prefetch)를 켜두면 다른 탭에 있는 동안 홈 화면을 미리 한 번 그려두는데,
            // 그 시점엔 아직 체크인·일정 같은 데이터를 못 가져온 상태라 그 "빈 상태"가 그대로
            // 캐시됐다가 실제로 탭을 누르면 다시 보여지는 문제가 있었다(오늘 컨디션 체크를 이미
            // 했는데도 다시 묻는 화면이 뜸). 탭 이동은 어차피 즉시 눌러서 가는 거라 미리 불러올
            // 필요가 없어서, 끄는 게 더 안전하다.
            prefetch={false}
            // 탭은 배경이 투명해서 어두워지는 효과(globals.css)만으론 티가 안 나 누르는 동안 배경을 깐다
            className={`flex flex-col items-center gap-1 rounded-xl px-4 py-1.5 active:bg-slate-100 dark:active:bg-slate-800 ${
              active ? "text-sky-500 dark:text-sky-400" : "text-slate-400 dark:text-slate-500"
            }`}
          >
            <span className="relative">
              <Icon className="h-6 w-6" />
              {badgeCount > 0 && (
                <span
                  className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white"
                  aria-label={`읽지 않은 알림 ${badgeCount}개`}
                >
                  {badgeCount > 9 ? "9+" : badgeCount}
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
