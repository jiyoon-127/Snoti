// 캘린더/일정 화면에서 공통으로 쓰는 날짜·시간 표시 헬퍼. 전부 한국 시간(KST) 기준으로 계산한다.
import { formatMinutesKorean } from "@/lib/duration";

const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"]; // 일요일=0 ... 토요일=6

function kstDateOnly(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

// 날짜 문자열을 UTC 자정으로 다시 앵커링해서 요일만 뽑아낸다.
// (요일은 시각과 무관하게 "그 날짜" 하나로 정해지므로, 임의의 UTC 자정에 앵커링해도 안전하다)
function sundayFirstWeekday(iso: string): number {
  return new Date(`${kstDateOnly(iso)}T00:00:00Z`).getUTCDay();
}

export function toDateOnly(iso: string): string {
  return kstDateOnly(iso);
}

// DB에서 돌려받은 timestamptz는 UTC로 정규화되어 있어(+09:00 표시가 그대로 남아있지 않음),
// 시(hour)를 뽑을 때도 문자열을 그냥 자르면 안 되고 Asia/Seoul 기준으로 다시 변환해야 한다.
export function toHourKst(iso: string): number {
  const hourText = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    hour12: false,
  }).format(new Date(iso));
  return Number(hourText) % 24; // 일부 환경에서 자정을 "24"로 표기하는 ICU 이슈 방지
}

export function todayDateOnly(): string {
  return kstDateOnly(new Date().toISOString());
}

// 날짜(YYYY-MM-DD)에 일수를 더한다 — 음수도 가능(뒤로 가기). 홈 캘린더 일/주 보기 넘기기 등에서 쓴다.
export function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// "5/14 목" 형태
export function toDateLabel(iso: string): string {
  const [, month, day] = kstDateOnly(iso).split("-").map(Number);
  return `${month}/${day} ${WEEKDAY_LABELS[sundayFirstWeekday(iso)]}`;
}

// "목" 형태 (요일 글자만)
export function weekdayLabel(iso: string): string {
  return WEEKDAY_LABELS[sundayFirstWeekday(iso)];
}

// "5월 14일" 형태 (요일 없이)
export function toMonthDay(iso: string): { month: number; day: number } {
  const [, month, day] = kstDateOnly(iso).split("-").map(Number);
  return { month, day };
}

// "11:00 — 11:40" 형태
export function toTimeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  });
}

export function toTimeRangeLabel(startsAt: string, endsAt: string): string {
  return `${toTimeLabel(startsAt)} — ${toTimeLabel(endsAt)}`;
}

// "오후 4시" / "오후 4시 30분" 형태 — 스트릭 화면의 "내일 첫 일정은 N시예요" 같은 문장용.
export function toKoreanTimeLabel(iso: string): string {
  const date = new Date(iso);
  const hour = toHourKst(iso);
  const minuteText = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    minute: "2-digit",
  }).format(date);
  const minute = Number(minuteText);
  const period = hour < 12 ? "오전" : "오후";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0 ? `${period} ${displayHour}시` : `${period} ${displayHour}시 ${minute}분`;
}

// 캘린더에서 어떤 과목의 공부 시간인지 한눈에 보이도록 제목 앞에 [과목명]을 붙인다. DB에 저장할 때
// 미리 붙여두지 않고 "표시할 때마다" 계산한다 — 과목명을 바꾸거나 다른 과목으로 옮기면 courses 테이블
// 값이 바로 최신이라, 저장된 제목 문자열을 일일이 찾아 고쳐줄 필요 없이 항상 맞게 보인다.
export function withCourseBracket(courseName: string | null | undefined, title: string): string {
  // 즉석 기록은 제목이 과목명 그대로("회로이론")이거나 이미 "[회로이론] 과제명"으로 저장돼서,
  // 그대로 붙이면 "[회로이론] 회로이론"처럼 겹쳐 보인다 — 그런 경우엔 한 번만 쓴다.
  if (!courseName) return title;
  const name = courseName.trim();
  const trimmedTitle = title.trim();
  if (trimmedTitle === name || trimmedTitle.startsWith(`[${name}]`)) return title;
  return `[${name}] ${title}`;
}

// class 블록(수업 시간)은 제목이 과목명 그 자체이고, study 블록(공부 시간)은 "[과목명] 과제명"이다.
// 둘 다 저장된 title 문자열을 그대로 믿지 않고 courseName(그때그때 조인되는 값)을 우선해서 만든다 —
// 그래야 과목명을 나중에 바꾸거나 다른 과목으로 옮겨도, 저장된 문자열을 찾아 고쳐줄 필요 없이
// 캘린더 어디서든 항상 최신 과목명으로 보인다.
export function scheduleBlockDisplayTitle(block: {
  tone: string;
  title: string;
  courseName?: string | null;
}): string {
  if (block.tone === "class") return block.courseName ?? block.title;
  // personal(가져온 캘린더 일정)도 사용자가 과목을 지정해두면 study와 똑같이 [과목명]을 붙여서 보여준다.
  if (block.tone === "study" || block.tone === "personal") return withCourseBracket(block.courseName, block.title);
  return block.title;
}

export function toMinutes(startsAt: string, endsAt: string): number {
  return Math.round((new Date(endsAt).getTime() - new Date(startsAt).getTime()) / (60 * 1000));
}

// "40분" 형태
export function toDurationLabel(startsAt: string, endsAt: string): string {
  return formatMinutesKorean(toMinutes(startsAt, endsAt));
}

// 월=0 ... 일=6 (WeekGrid가 월~금 그리드를 그릴 때 쓰는 인덱스)
export function weekdayIndexMonFirst(iso: string): number {
  return (sundayFirstWeekday(iso) + 6) % 7;
}

export type WeekDayInfo = { label: string; date: number; isToday: boolean; dateIso: string };

// 오늘이 포함된 주의 월~일 7일 날짜 목록을 만든다. WeekGrid에 그대로 prop으로 넘기면 된다.
// (예전엔 월~금 5일만 만들었는데, 주말에도 개인 일정·가져온 캘린더 일정이 얼마든지 있을 수 있어서
// 7일 전부로 바꿨다 — 주 보기에서 토·일요일 일정이 아예 안 보이던 문제)
// weekOffset: 0=이번 주, 1=다음 주, -1=지난 주 (직접 배치 화면에서 주 단위로 넘길 때 씀).
export function buildCurrentWeek(weekOffset = 0): WeekDayInfo[] {
  const todayIso = todayDateOnly();
  const mondayOffsetDays = -weekdayIndexMonFirst(`${todayIso}T00:00:00+09:00`) + weekOffset * 7;
  const monday = new Date(`${todayIso}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() + mondayOffsetDays);

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setUTCDate(date.getUTCDate() + index);
    const dateIso = date.toISOString().slice(0, 10);
    return {
      label: WEEKDAY_LABELS[(index + 1) % 7], // 월요일=index0 -> 일요일이 0인 배열이라 (index+1)%7
      date: date.getUTCDate(),
      isToday: dateIso === todayIso,
      dateIso,
    };
  });
}

// 날짜(YYYY-MM-DD) + 시(0~23)를 KST(+09:00 고정 오프셋) timestamptz 문자열로 만든다.
// schedule_blocks.starts_at/ends_at에 그대로 넣을 수 있는 형태.
export function toKstDateTimeIso(dateIso: string, hour: number, minute = 0): string {
  return `${dateIso}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+09:00`;
}

// KST ISO 문자열에 분을 더한다 — 자정을 넘어가면 다음 날짜로 자연스럽게 넘어간다
// (직접 배치에서 21시 시작 + 3시간처럼 자정을 넘는 경우를 안전하게 처리하기 위함).
export function addMinutesToIso(iso: string, minutes: number): string {
  const shifted = new Date(new Date(iso).getTime() + minutes * 60000);
  const kst = new Date(shifted.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  const hh = String(kst.getUTCHours()).padStart(2, "0");
  const mm = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${hh}:${mm}:00+09:00`;
}
