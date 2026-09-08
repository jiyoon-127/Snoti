// iCalendar(.ics) 생성 헬퍼 — RFC 5545 최소 요건만 직접 구현 (외부 라이브러리 불필요).
// Google/Apple 캘린더는 포맷이 살짝만 어긋나도 파일 전체를 무시하는 경우가 많아서,
// 줄바꿈(CRLF)·줄 접기(75옥텟)·특수문자 이스케이프까지 꼼꼼히 맞춰준다.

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
};

export function buildIcsCalendar(events: IcsEvent[]): string {
  const dtstamp = toIcsUtc(new Date().toISOString());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Snoti//Schedule Export//KO",
    "CALSCALE:GREGORIAN",
  ];

  for (const event of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${toIcsUtc(event.dtstart)}`,
      `DTEND:${toIcsUtc(event.dtend)}`,
      `SUMMARY:${escapeIcsText(event.summary)}`,
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
