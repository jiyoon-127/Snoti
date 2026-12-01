"use client";

import { useEffect, useState } from "react";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { HelpText } from "@/components/features/settings/HelpText";
import { createClient } from "@/lib/supabase/client";
import { getExistingPushSubscription } from "@/lib/notifications/push";
import { STATUS_CARD_TAG } from "@/lib/notifications/statusCard";

const LABEL = "알림창에 오늘 일정 띄우기";

// 안드로이드 전용 — 알림창에 알림 하나를 계속 두고 지금 일정·다음 일정·오늘 마감 과제를 시간에 맞춰 바꿔 보여준다
// (sendStatusCards.ts). 위젯을 만들 수 없는 웹앱이라 그 대신이다. 아이폰 웹앱은 이런 알림을 지원하지 않아서
// 안드로이드에서만 보여준다. 이 기기(푸시 구독)에만 켜진다.
export function StatusCardField() {
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!/Android/i.test(navigator.userAgent)) return;
    let cancelled = false;
    (async () => {
      const subscription = await getExistingPushSubscription();
      if (!subscription || cancelled) return;
      const { data } = await createClient()
        .from("push_subscriptions")
        .select("status_card_enabled")
        .eq("endpoint", subscription.endpoint)
        .maybeSingle();
      if (cancelled) return;
      setEndpoint(subscription.endpoint);
      setEnabled(data?.status_card_enabled ?? false);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleChange(next: boolean) {
    if (!endpoint) return;
    setIsSaving(true);
    setError(null);
    setEnabled(next);
    try {
      const response = await fetch("/api/push/status-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint, enabled: next }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "설정을 바꾸지 못했어요.");
      if (!next) {
        // 끄면 알림창에 떠 있던 것도 바로 닫는다.
        const registration = await navigator.serviceWorker.getRegistration("/sw.js");
        const shown = (await registration?.getNotifications({ tag: STATUS_CARD_TAG })) ?? [];
        shown.forEach((notification) => notification.close());
      }
    } catch (err) {
      setEnabled(!next);
      setError(err instanceof Error ? err.message : "설정을 바꾸지 못했어요.");
    } finally {
      setIsSaving(false);
    }
  }

  if (enabled === null) return null;

  return (
    <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{LABEL}</p>
          <HelpText
            text="알림창에 지금·다음 일정과 오늘 마감을 띄워요"
            more="시간에 맞춰 내용이 바뀌고 소리는 나지 않아요. 이 휴대폰에만 적용돼요."
            size="xs"
            className="mt-0.5"
          />
        </div>
        <ToggleSwitch checked={enabled} onChange={handleChange} label={LABEL} />
      </div>
      {isSaving && <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">처리 중...</p>}
      {error && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}
