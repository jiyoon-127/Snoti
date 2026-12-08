"use client";

import { useEffect, useState } from "react";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { HelpText } from "@/components/ui/HelpText";
import { createClient } from "@/lib/supabase/client";
import { FOCUS_START_DAILY_LIMIT_OPTIONS } from "@/lib/notifications/focusStart";
import {
  loadNotificationPreferences,
  updateFocusStartDailyLimit,
  updateNotificationPreference,
  type NotificationPreferenceKey,
  type NotificationPreferences,
} from "@/lib/supabase/notificationPreferences";

// 설정 "알림" 칸의 종류별 스위치 — 계정 전체에 적용돼서 이 기기 알림을 꺼 둬도 항상 보인다 (기획안 12-c 알림 피로도).
const ITEMS: { key: NotificationPreferenceKey; label: string; description: string; more?: string }[] = [
  {
    key: "focusStart",
    label: "집중 시작 알림",
    description: "공부 시작 직전에 알려줘요",
    more: "그날 첫 공부, 또는 2시간 넘게 쉰 뒤의 공부 직전에만 보내요.",
  },
  {
    key: "morningSummary",
    label: "아침 요약 · 마감 알림",
    description: "아침 8시 · 오늘 일정과 내일 마감",
  },
  {
    key: "eveningReminder",
    label: "저녁 스트릭 알림",
    description: "잠들기 30분 전에 알려줘요",
    more: "그날 아무것도 안 했거나 남은 공부가 있을 때만 보내요.",
  },
  {
    key: "friends",
    label: "친구 알림",
    description: "친구 요청·수락을 모아서 알려줘요",
    more: "아침 8시와 잠들기 전 알림에 함께 넣어 보내요.",
  },
]

export function NotificationTypesField() {
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadNotificationPreferences(createClient())
      .then((loaded) => {
        if (!cancelled) setPreferences(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleChange(key: NotificationPreferenceKey, enabled: boolean) {
    if (!preferences) return;
    const previous = preferences;
    setPreferences({ ...preferences, [key]: enabled, ...(key === "focusStart" ? { focusStartAutoOffAt: null } : {}) });
    setError(null);
    try {
      await updateNotificationPreference(createClient(), key, enabled);
    } catch (err) {
      setPreferences(previous);
      setError(err instanceof Error ? err.message : "알림 설정을 바꾸지 못했어요.");
    }
  }

  async function handleLimitChange(limit: number) {
    if (!preferences) return;
    const previous = preferences;
    setPreferences({ ...preferences, focusStartDailyLimit: limit });
    setError(null);
    try {
      await updateFocusStartDailyLimit(createClient(), limit);
      // 연속 무시로 줄어든 개수는 새로 고른 값 기준으로 다시 계산되므로 다시 읽어온다.
      const reloaded = await loadNotificationPreferences(createClient());
      if (reloaded) setPreferences(reloaded);
    } catch (err) {
      setPreferences(previous);
      setError(err instanceof Error ? err.message : "알림 개수를 바꾸지 못했어요.");
    }
  }

  if (!preferences) return null;

  return (
    <div className="mt-4 flex flex-col gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
      {ITEMS.map((item) => (
        <div key={item.key}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{item.label}</p>
              <HelpText text={item.description} more={item.more} size="xs" className="mt-0.5" />
            </div>
            <ToggleSwitch
              checked={preferences[item.key]}
              onChange={(next) => handleChange(item.key, next)}
              label={item.label}
            />
          </div>
          {item.key === "focusStart" && preferences.focusStart && (
            <div className="mt-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">하루 최대</p>
              <div className="mt-1 flex gap-2">
                {FOCUS_START_DAILY_LIMIT_OPTIONS.map((limit) => (
                  <button
                    key={limit}
                    type="button"
                    onClick={() => handleLimitChange(limit)}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${
                      preferences.focusStartDailyLimit === limit
                        ? "bg-sky-500 text-white"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {limit}개{limit === 2 ? " (추천)" : ""}
                  </button>
                ))}
              </div>
              {preferences.focusStartCurrentLimit < preferences.focusStartDailyLimit && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                  최근 알림을 연달아 놓쳐서 지금은 하루 {preferences.focusStartCurrentLimit}개만 보내요. 알림에 한 번
                  반응하면 다시 {preferences.focusStartDailyLimit}개로 돌아가요.
                </p>
              )}
            </div>
          )}
          {item.key === "focusStart" && !preferences.focusStart && preferences.focusStartAutoOffAt && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              최근 집중 시작 알림을 5번 연속 놓쳐서 잠시 껐어요. 다시 받고 싶으면 켜주세요.
            </p>
          )}
        </div>
      ))}
      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}
