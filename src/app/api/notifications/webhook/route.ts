import { NextResponse } from "next/server";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  BATCHED_PUSH_TYPES,
  notificationMessage,
  notificationUrl,
  type NotificationPayload,
  type NotificationType,
} from "@/lib/notifications/messageFor";

export const runtime = "nodejs";

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT;
// Supabase Database Webhook 설정에서 커스텀 헤더로 이 값을 실어 보내면(예: x-webhook-secret),
// 아무나 이 URL에 POST해서 남에게 가짜 푸시를 보내는 걸 막을 수 있다.
const WEBHOOK_SECRET = process.env.NOTIFICATIONS_WEBHOOK_SECRET;

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

type NotificationWebhookPayload = {
  type: string; // "INSERT"
  table: string;
  record?: {
    user_id?: string;
    actor_user_id?: string | null;
    type?: NotificationType;
    payload?: NotificationPayload | null;
  };
};

export async function POST(request: Request) {
  if (WEBHOOK_SECRET) {
    const headerSecret = request.headers.get("x-webhook-secret");
    if (headerSecret !== WEBHOOK_SECRET) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  // VAPID 키가 아직 없으면(설정 전) 조용히 건너뛴다 — 인앱 알림함엔 이미 기록이 남아있고,
  // 200을 돌려줘야 Supabase가 이 훅을 "실패"로 보고 재시도하지 않는다.
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    return NextResponse.json({ skipped: "vapid keys not configured" });
  }

  const payload = (await request.json().catch(() => null)) as NotificationWebhookPayload | null;
  const userId = payload?.record?.user_id;
  const notificationType = payload?.record?.type;

  if (!userId || !notificationType) {
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }

  // 친구 알림은 바로 푸시하지 않고 아침 요약·저녁 알림에 묶는다(friendDigest.ts) — 알림함에는 이미 남아 있다.
  if (BATCHED_PUSH_TYPES.includes(notificationType)) {
    return NextResponse.json({ skipped: "batched into morning/evening digest" });
  }

  const supabase = createAdminClient();

  // 설정에서 이 종류의 알림을 꺼뒀으면 푸시는 보내지 않는다 (인앱 알림함엔 그대로 남는다).
  const { data: preferences } = await supabase
    .from("profiles")
    .select("notify_focus_start, notify_morning_summary, notify_evening_reminder, notify_friends")
    .eq("id", userId)
    .maybeSingle();
  const PREFERENCE_BY_TYPE: Record<NotificationType, keyof NonNullable<typeof preferences>> = {
    focus_start: "notify_focus_start",
    today_summary: "notify_morning_summary",
    daily_reminder: "notify_evening_reminder",
    friend_request: "notify_friends",
    friend_accepted: "notify_friends",
  };
  if (preferences && preferences[PREFERENCE_BY_TYPE[notificationType]] === false) {
    return NextResponse.json({ skipped: "turned off in settings" });
  }

  const [{ data: subscriptions, error: subscriptionsError }, actorProfile] = await Promise.all([
    supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth_key").eq("user_id", userId),
    payload?.record?.actor_user_id
      ? supabase
          .from("profiles")
          .select("display_name")
          .eq("id", payload.record.actor_user_id)
          .maybeSingle()
          .then(({ data }) => data)
      : Promise.resolve(null),
  ]);

  if (subscriptionsError) {
    return NextResponse.json({ error: subscriptionsError.message }, { status: 500 });
  }

  const body = notificationMessage(notificationType, actorProfile?.display_name ?? null, payload?.record?.payload);
  const pushPayload = JSON.stringify({
    title: "Snoti",
    body,
    url: notificationUrl(notificationType, payload?.record?.payload),
  });

  let sentCount = 0;
  await Promise.all(
    (subscriptions ?? []).map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth_key },
          },
          pushPayload
        );
        sentCount += 1;
      } catch (error) {
        // 발송 실패(구독 만료 등)는 조용히 무시 — notifications 테이블엔 이미 인앱 알림이 남아있다.
        // 404/410(구독이 더 이상 유효하지 않음)이면 이 참에 정리한다.
        const statusCode = (error as { statusCode?: number } | null)?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", subscription.id);
        }
      }
    })
  );

  return NextResponse.json({ sent: sentCount, total: subscriptions?.length ?? 0 });
}
