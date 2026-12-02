import type { SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";
import type { Database } from "@/lib/supabase/types";
import { isImportedAllDayEvent } from "@/lib/scheduling/placeStudyBlocks";
import { scheduleBlockDisplayTitle, withCourseBracket } from "@/lib/scheduling/format";
import { buildStatusCard, STATUS_CARD_TAG, type StatusCardBlock, type StatusCardDeadline } from "@/lib/notifications/statusCard";

type TypedClient = SupabaseClient<Database>;

type StatusCardSubscription = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  status_card_last: string | null;
};

const HOUR_MS = 60 * 60 * 1000;

function kstToday(nowIso: string): string {
  return new Date(Date.parse(nowIso) + 9 * HOUR_MS).toISOString().slice(0, 10);
}

function configureWebPush(): boolean {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return false;
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  return true;
}

// 사람별 오늘 일정·오늘 마감 과제를 불러와 상태 알림 내용을 만든다.
async function loadCardsByUser(supabase: TypedClient, userIds: string[], nowIso: string) {
  const today = kstToday(nowIso);
  const [blocks, assignments] = await Promise.all([
    supabase
      .from("schedule_blocks")
      .select("user_id, tone, title, starts_at, ends_at, status, calendar_import_id, assignment_id, courses(name)")
      .in("user_id", userIds)
      .neq("status", "incomplete") // 못 해서 다른 시간으로 옮긴 공부는 뺀다
      .gte("starts_at", `${today}T00:00:00+09:00`)
      .lte("starts_at", `${today}T23:59:59+09:00`),
    supabase
      .from("assignments")
      .select("title, due_time, courses!inner(user_id, name)")
      .in("courses.user_id", userIds)
      .eq("due_date", today)
      .eq("is_completed", false),
  ]);
  if (blocks.error) throw new Error(blocks.error.message);
  if (assignments.error) throw new Error(assignments.error.message);

  const blocksByUser = new Map<string, StatusCardBlock[]>();
  for (const row of blocks.data ?? []) {
    // 하루 종일 일정(공휴일 등)과 0분짜리 마감 표시는 "지금/다음 일정"이 아니다.
    if (isImportedAllDayEvent(row) || Date.parse(row.starts_at) === Date.parse(row.ends_at)) continue;
    // 과제로 등록된 가져온 일정은 마감 표시일 뿐 — 화면에서처럼 여기서도 뺀다(마감은 "오늘 마감" 줄에 나온다).
    if (row.calendar_import_id && row.assignment_id) continue;
    const courseName = (row.courses as { name: string } | null)?.name ?? null;
    const list = blocksByUser.get(row.user_id) ?? [];
    list.push({
      label: scheduleBlockDisplayTitle({ tone: row.tone, title: row.title, courseName }),
      startsAt: row.starts_at,
      endsAt: row.ends_at,
    });
    blocksByUser.set(row.user_id, list);
  }

  const deadlinesByUser = new Map<string, StatusCardDeadline[]>();
  for (const row of assignments.data ?? []) {
    const course = row.courses as unknown as { user_id: string; name: string };
    const list = deadlinesByUser.get(course.user_id) ?? [];
    list.push({
      label: withCourseBracket(course.name, row.title),
      dueAt: `${today}T${(row.due_time ?? "23:59").slice(0, 5)}:00+09:00`,
    });
    deadlinesByUser.set(course.user_id, list);
  }

  return (userId: string) =>
    buildStatusCard(nowIso, blocksByUser.get(userId) ?? [], deadlinesByUser.get(userId) ?? []);
}

async function sendToSubscriptions(
  supabase: TypedClient,
  subscriptions: StatusCardSubscription[],
  nowIso: string,
  options: { force: boolean }
): Promise<number> {
  if (subscriptions.length === 0 || !configureWebPush()) return 0;
  const cardFor = await loadCardsByUser(supabase, [...new Set(subscriptions.map((sub) => sub.user_id))], nowIso);

  let sent = 0;
  for (const subscription of subscriptions) {
    const card = cardFor(subscription.user_id);
    const content = JSON.stringify(card);
    if (!options.force && content === subscription.status_card_last) continue;
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth_key } },
        // silent: 내용이 바뀔 때마다 소리·진동이 나지 않게. sw.js가 tag가 같은 알림을 바꿔 끼운다.
        JSON.stringify({ ...card, url: "/home", tag: STATUS_CARD_TAG, silent: true, sticky: true })
      );
      await supabase.from("push_subscriptions").update({ status_card_last: content }).eq("id", subscription.id);
      sent += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number } | null)?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await supabase.from("push_subscriptions").delete().eq("id", subscription.id);
      }
    }
  }
  return sent;
}

// 5분마다(focus-start 크론) — 상태 알림을 켠 모든 기기에, 내용이 바뀐 경우만 보낸다.
export async function sendStatusCards(supabase: TypedClient, nowIso: string): Promise<{ sent: number }> {
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth_key, status_card_last")
    .eq("status_card_enabled", true);
  if (error) throw new Error(error.message);
  return { sent: await sendToSubscriptions(supabase, data ?? [], nowIso, { force: false }) };
}

// 설정에서 막 켰을 때 — 5분을 기다리지 않고 그 기기에 바로 보낸다.
export async function sendStatusCardNow(supabase: TypedClient, subscriptionId: string): Promise<void> {
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth_key, status_card_last")
    .eq("id", subscriptionId)
    .eq("status_card_enabled", true);
  if (error) throw new Error(error.message);
  await sendToSubscriptions(supabase, data ?? [], new Date().toISOString(), { force: true });
}
