// iCalendar(.ics) 생성/파싱 헬퍼.
// 내보내기(build)는 RFC 5545 최소 요건만 직접 구현했지만(외부 라이브러리 불필요),
// 가져오기(parse)는 반복 일정(RRULE) 전개까지 직접 짜면 범위를 크게 넘어서므로 node-ical을 쓴다.
// Google/Apple 캘린더는 포맷이 살짝만 어긋나도 파일 전체를 무시하는 경우가 많아서,
// 줄바꿈(CRLF)·줄 접기(75옥텟)·특수문자 이스케이프까지 꼼꼼히 맞춰준다.
import ical, { type VEvent, type VTodo, type ParameterValue } from "node-ical";

const ICS_LINE_FOLD_LIMIT = 75; // RFC 5545 3.1 — 한 줄은 75옥텟까지, 넘으면 다음 줄로 접어서 이어 붙인다

// timestamptz 문자열(오프셋 포함, 예: "2026-09-09T18:00:00+09:00")을 iCalendar UTC 표기로 바꾼다.
function toIcsUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

// TEXT 값 안의 역슬래시/세미콜론/쉼표/줄바꿈은 반드시 이스케이프해야 한다 (RFC 5545 3.3.11).
function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\n|\r/g, "\\n");
}

// UTF-8 바이트 기준으로 75옥텟을 넘는 줄을 접는다. 이어지는 줄은 공백 1칸으로 시작해야 하고,
// 멀티바이트(한글 등) 문자 중간을 잘라서 깨뜨리면 안 되므로 continuation byte 위치에서 물러난다.
function foldLine(line: string): string {
  const bytes = Buffer.from(line, "utf-8");
  if (bytes.length <= ICS_LINE_FOLD_LIMIT) return line;

  const chunks: string[] = [];
  let start = 0;
  let limit = ICS_LINE_FOLD_LIMIT;
  while (start < bytes.length) {
    let end = Math.min(start + limit, bytes.length);
    while (end > start && (bytes[end] & 0xc0) === 0x80) {
      end -= 1;
    }
    chunks.push(bytes.subarray(start, end).toString("utf-8"));
    start = end;
    limit = ICS_LINE_FOLD_LIMIT - 1; // 이어지는 줄은 맨 앞 공백 1칸만큼 한도가 줄어든다
  }
  return chunks.join("\r\n ");
}

export type IcsEvent = {
  uid: string;
  dtstart: string; // ISO (오프셋 포함) — schedule_blocks.starts_at / quick_tasks.due_at 그대로 넘기면 됨
  dtend: string;
  summary: string;
  // KLMS(Moodle) 등 일부 캘린더는 이벤트마다 과목 코드를 CATEGORIES로 붙여준다(예: "EE.20001_2026_3").
  // 과목 자동 분류(calendar_import_course_mappings)에 쓴다 — 여러 개면 첫 번째 것만 쓴다.
  // buildIcsCalendar(내보내기)는 이 값을 안 쓰므로 선택 필드다.
  category?: string | null;
  // 내보내기 전용 — true면 dtstart/dtend가 "YYYY-MM-DD"(끝은 다음 날, 규격상 끝 날짜는 포함 안 됨)이고
  // 하루 종일 일정(DTSTART;VALUE=DATE)으로 쓴다. 시각으로 흉내 내면 구글 캘린더에서 하루 밀려 보이거나
  // "오전 9시~다음 날 오전 9시"처럼 보인다.
  allDay?: boolean;
};

// calendarName을 주면(구독 주소) 구글 캘린더 등에서 그 이름의 캘린더 하나로 묶여 보인다 — 색을 따로
// 정하거나 켜고 끌 수 있다. REFRESH-INTERVAL은 다시 가져올 간격 제안인데, 구글은 무시하고 자기 주기
// (보통 몇 시간~하루)로 가져온다.
export function buildIcsCalendar(events: IcsEvent[], options: { calendarName?: string } = {}): string {
  const dtstamp = toIcsUtc(new Date().toISOString());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Snoti//Schedule Export//KO",
    "CALSCALE:GREGORIAN",
  ];
  if (options.calendarName) {
    lines.push(
      `X-WR-CALNAME:${escapeIcsText(options.calendarName)}`,
      "X-WR-TIMEZONE:Asia/Seoul",
      "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
      "X-PUBLISHED-TTL:PT1H"
    );
  }

  for (const event of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${dtstamp}`,
      ...(event.allDay
        ? [`DTSTART;VALUE=DATE:${event.dtstart.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${event.dtend.replace(/-/g, "")}`]
        : [`DTSTART:${toIcsUtc(event.dtstart)}`, `DTEND:${toIcsUtc(event.dtend)}`]),
      `SUMMARY:${escapeIcsText(event.summary)}`,
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

// 하루 종일 일정(DTSTART;VALUE=DATE)은 node-ical이 "서버 시간대의 그날 0시"로 만들어 준다 — 서버(Vercel)는
// 세계 표준시라, 12/5 하루 종일 일정이 그대로 저장하면 "12/5 09:00 ~ 12/6 09:00(한국 시간)"이 됐다. 날짜만
// 꺼내서 한국 시간 그날 0시로 다시 만든다(끝은 다음 날 0시라 길이 24시간 — isImportedAllDayEvent 기준 그대로).
function allDayKstIso(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T00:00:00+09:00`;
}

function toStoredIso(date: Date, isAllDay: boolean): string {
  return isAllDay ? allDayKstIso(date) : date.toISOString();
}

// 과거 데이터까지 다 가져올 필요는 없어서 -7일부터만 가져오되, 미래 쪽은 한 학기(보통 16주 안팎)를
// 넉넉히 덮도록 넓게 잡는다. 예전엔 +90일이었는데, 학기 초에 강의계획서 전체 과제가 한꺼번에
// 올라오는 LMS 캘린더(KLMS 등)의 경우 학기 뒷부분 과제 마감일이 90일을 넘어가서 아예 안 들어오는
// 문제가 있었다 — 캘린더에 분명히 있는 과제인데 Snoti엔 안 뜬다는 피드백이 이 때문이었다.
const IMPORT_RANGE_DAYS_BEFORE = 7;
const IMPORT_RANGE_DAYS_AFTER = 200;

// Moodle 계열(KLMS 등) 캘린더는 과제 마감 이벤트 제목 끝에 기계적으로 " is due"를 붙인다.
// 근데 이건 Moodle만의 습관이라, 다른 캘린더(Google/Outlook 등)에서 어쩌다 제목이 실제로
// "...is due"로 끝나는 경우까지 똑같이 잘라버리면 안 된다 — 그래서 PRODID로 Moodle이
// 확인됐을 때만 이 정리를 적용한다.
const TITLE_SUFFIX_PATTERNS = [/\s+is due$/i];

function textOf(
  value: ParameterValue<string> | undefined,
  fallback: string,
  shouldCleanSuffix: boolean
): string {
  if (!value) return fallback;
  const raw = typeof value === "string" ? value : value.val;
  if (!shouldCleanSuffix) return raw;
  return TITLE_SUFFIX_PATTERNS.reduce((result, pattern) => result.replace(pattern, ""), raw).trim();
}

// ICS 텍스트를 파싱해서 표준 이벤트 목록으로 돌려준다. 반복 일정(RRULE)은 오늘 -7일~+90일
// 범위 안에서 실제 발생 인스턴스로 전개하고, 각 인스턴스마다 고유한 uid를 붙여서
// (schedule_blocks의 (user_id, external_uid) 유니크 인덱스 기준 upsert가 정확히 동작하게) 반환한다.
export function parseIcsCalendar(icsText: string): IcsEvent[] {
  const parsed = ical.sync.parseICS(icsText);
  // 캘린더 전체의 PRODID(이 파일을 누가 만들었는지)를 보고 Moodle(KLMS 등) 여부를 판단한다 —
  // 이벤트별이 아니라 캘린더 전체에 한 번 붙는 값이라 여기서 한 번만 확인하면 된다.
  const isMoodleSource = /moodle/i.test(parsed.vcalendar?.prodid ?? "");
  const components = Object.values(parsed);
  const events = components.filter((component): component is VEvent => component?.type === "VEVENT");
  // 학교 LMS(KLMS 등 Moodle 계열) 캘린더는 과제 마감일을 VEVENT가 아니라 VTODO(할 일, DUE 날짜만
  // 있음)로 내보내는 경우가 흔하다 — VEVENT만 읽으면 이런 과제가 통째로 안 보이게 된다.
  const todos = components.filter((component): component is VTodo => component?.type === "VTODO");

  const now = new Date();
  const rangeStart = new Date(now.getTime() - IMPORT_RANGE_DAYS_BEFORE * 24 * 60 * 60 * 1000);
  const rangeEnd = new Date(now.getTime() + IMPORT_RANGE_DAYS_AFTER * 24 * 60 * 60 * 1000);

  const result: IcsEvent[] = [];

  for (const event of events) {
    const category = event.categories?.[0] ?? null;

    if (event.rrule) {
      const instances = ical.expandRecurringEvent(event, { from: rangeStart, to: rangeEnd });
      for (const instance of instances) {
        result.push({
          uid: `${event.uid}-${instance.start.toISOString()}`,
          dtstart: toStoredIso(instance.start, instance.isFullDay),
          dtend: toStoredIso(instance.end, instance.isFullDay),
          summary: textOf(instance.summary, "제목 없음", isMoodleSource),
          category,
        });
      }
      continue;
    }

    if (!event.start) continue;
    const start = event.start;
    const isAllDay = start.dateOnly === true;
    // DTEND가 없는 이벤트는 드물지만 규격상 허용되므로, 1시간짜리로 취급한다(하루 종일이면 하루).
    const end = event.end ?? new Date(start.getTime() + (isAllDay ? 24 : 1) * 60 * 60 * 1000);

    if (end < rangeStart || start > rangeEnd) continue;

    result.push({
      uid: event.uid,
      dtstart: toStoredIso(start, isAllDay),
      dtend: toStoredIso(end, isAllDay),
      summary: textOf(event.summary, "제목 없음", isMoodleSource),
      category,
    });
  }

  for (const todo of todos) {
    if (!todo.due) continue; // 마감일 자체가 없는 할 일은 캘린더에 앉힐 기준이 없어 건너뛴다
    // 날짜만 있는 마감(DUE;VALUE=DATE)은 서버 시간대 0시가 아니라 한국 시간 그날 23:59로 본다(과제 목록과 같은 기준).
    const due = todo.due.dateOnly
      ? new Date(allDayKstIso(todo.due).replace("T00:00:00", "T23:59:00"))
      : todo.due;
    // VTODO는 "그 시각까지 끝내야 하는 일" 한 시점이라, 마감 직전 1시간짜리 일정으로 표시한다.
    const start = new Date(due.getTime() - 60 * 60 * 1000);

    if (due < rangeStart || start > rangeEnd) continue;

    result.push({
      uid: todo.uid,
      dtstart: start.toISOString(),
      dtend: due.toISOString(),
      summary: textOf(todo.summary, "제목 없음", isMoodleSource),
      category: todo.categories?.[0] ?? null,
    });
  }

  return result;
}
