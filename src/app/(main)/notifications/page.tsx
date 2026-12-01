"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, UserPlusIcon, FlameIcon, BellIcon, CalendarIcon, PlayIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/Spinner";
import { createClient } from "@/lib/supabase/client";
import {
  loadNotifications,
  markRead,
  markAllRead,
  notifyNotificationsChanged,
  type AppNotification,
} from "@/lib/supabase/notifications";
import { notificationMessage, notificationUrl } from "@/lib/notifications/messageFor";
import { formatRelativeTimeKorean } from "@/lib/duration";

// `/notifications` — 알림함 (스펙 #15)
const HOME_ROUTE = "/home";

const TYPE_ICON: Record<AppNotification["type"], typeof UserPlusIcon> = {
  friend_request: UserPlusIcon,
  friend_accepted: UserPlusIcon,
  daily_reminder: FlameIcon,
  today_summary: CalendarIcon,
  focus_start: PlayIcon,
};

function routeFor(type: AppNotification["type"], payload: AppNotification["payload"]): string {
  // 푸시를 눌렀을 때 가는 곳이 따로 있으면 그대로 간다 — 집중 시작 알림은 그 공부의 집중 모드로,
  // 남은 공부가 담긴 저녁 리마인더는 다시 배치 화면으로.
  const pushUrl = notificationUrl(type, payload);
  if (pushUrl !== "/notifications") return pushUrl;
  if (type === "daily_reminder" || type === "today_summary") return HOME_ROUTE;
  return "/friends";
}

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<AppNotification[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const supabase = createClient();
        const result = await loadNotifications(supabase);
        if (!cancelled) setNotifications(result);
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "알림을 불러오지 못했어요.");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleMarkAllRead() {
    if (!notifications) return;
    setNotifications(notifications.map((notification) => ({ ...notification, isRead: true })));
    try {
      const supabase = createClient();
      await markAllRead(supabase);
      notifyNotificationsChanged();
    } catch {
      // 화면은 이미 읽음으로 바뀐 상태 유지 — 다음 새로고침 때 서버 값으로 다시 맞춰진다
    }
  }

  async function handleSelect(notification: AppNotification) {
    if (!notification.isRead) {
      setNotifications(
        (current) =>
          current?.map((item) =>
            item.id === notification.id ? { ...item, isRead: true } : item
          ) ?? current
      );
      try {
        const supabase = createClient();
        await markRead(supabase, notification.id);
        notifyNotificationsChanged();
      } catch {
        // 무시 — 읽음 표시 실패해도 이동은 계속 진행
      }
    }
    router.push(routeFor(notification.type, notification.payload));
  }

  const hasUnread = notifications?.some((notification) => !notification.isRead) ?? false;

  if (!loadError && notifications === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 px-4 pt-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push(HOME_ROUTE)}
            aria-label="뒤로"
            className="text-slate-400 dark:text-slate-500"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">알림</h1>
        </div>
        {hasUnread && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="text-sm font-semibold text-sky-600 dark:text-sky-400"
          >
            모두 읽음
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-24">
        {loadError && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
            {loadError}
          </div>
        )}

        {!loadError && notifications !== null && notifications.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <BellIcon className="h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-400 dark:text-slate-500">아직 알림이 없어요</p>
          </div>
        )}

        {!loadError && notifications !== null && notifications.length > 0 && (
          <div className="flex flex-col gap-2">
            {notifications.map((notification) => {
              const Icon = TYPE_ICON[notification.type];
              return (
                <button
                  key={notification.id}
                  type="button"
                  onClick={() => handleSelect(notification)}
                  className={
                    notification.isRead
                      ? "flex items-center gap-3 rounded-xl bg-white dark:bg-slate-900 p-4 text-left"
                      : "flex items-center gap-3 rounded-xl bg-sky-50 dark:bg-sky-500/10 p-4 text-left"
                  }
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-500/15 text-sky-500 dark:text-sky-400">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="flex-1">
                    <span className="block text-base font-semibold text-slate-900 dark:text-slate-50">
                      {notificationMessage(notification.type, notification.actorName, notification.payload)}
                    </span>
                    <span className="block text-sm text-slate-400 dark:text-slate-500">
                      {formatRelativeTimeKorean(notification.createdAt)}
                    </span>
                  </span>
                  {!notification.isRead && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
