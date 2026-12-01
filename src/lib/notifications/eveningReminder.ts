// 저녁 리마인더를 언제 보낼지 — 예전엔 모두에게 밤 9시에 보냈는데, 한창 공부할 시간이라는 의견으로
// 잠드는 시각(설정 > 수면 시간) 30분 전에 보내도록 바꿨다. 수면 시간을 안 정했으면 22:30(팀이 정한 값).
export const EVENING_REMINDER_BEFORE_BED_MINUTES = 30;
export const EVENING_REMINDER_DEFAULT_MINUTES = 22 * 60 + 30;
// 크론은 5분마다 돌지만 한두 번 건너뛰어도 빠지지 않게, 보낼 시각이 지나고 이만큼 안이면 보낸다
// (같은 날 두 번 보내지 않는 건 sendEveningReminders에서 막는다).
export const EVENING_REMINDER_WINDOW_MINUTES = 30;

const MINUTE_MS = 60 * 1000;

function kstDateOnly(ms: number): string {
  return new Date(ms + 9 * 60 * MINUTE_MS).toISOString().slice(0, 10);
}

function addDays(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// 그날 0시(KST)부터 몇 분 뒤에 보내는지. 정오 이전 취침(예: 01:00)은 placeStudyBlocks처럼 "다음 날
// 새벽"으로 봐서, 01:00에 자면 다음 날 00:30(= 24:30)에 그날 몫의 리마인더를 보낸다.
export function eveningReminderMinutes(bedtime: string | null): number {
  if (!bedtime) return EVENING_REMINDER_DEFAULT_MINUTES;
  const [hours, minutes] = bedtime.split(":").map(Number);
  let bed = hours * 60 + minutes;
  if (bed <= 12 * 60) bed += 24 * 60;
  return bed - EVENING_REMINDER_BEFORE_BED_MINUTES;
}

// 그 하루(KST 날짜) 몫의 저녁 리마인더를 보내는 시각(ms). 아침 요약이 "전날 저녁 리마인더 이후 온
// 친구 알림"을 셀 때도 이 시각을 기준으로 쓴다.
export function eveningReminderSendAt(dayIso: string, bedtime: string | null): number {
  return Date.parse(`${dayIso}T00:00:00+09:00`) + eveningReminderMinutes(bedtime) * MINUTE_MS;
}

// 지금 이 사람에게 저녁 리마인더를 보낼 차례면 그 리마인더가 다루는 하루(KST 날짜)를, 아니면 null.
// 자정 넘어 보내는 경우 다루는 하루는 전날이다("오늘 공부했는지"를 전날 기준으로 본다).
export function eveningReminderDay(nowIso: string, bedtime: string | null): string | null {
  const now = Date.parse(nowIso);
  const today = kstDateOnly(now);
  for (const day of [today, addDays(today, -1)]) {
    const sendAt = eveningReminderSendAt(day, bedtime);
    if (sendAt <= now && now - sendAt < EVENING_REMINDER_WINDOW_MINUTES * MINUTE_MS) return day;
  }
  return null;
}
