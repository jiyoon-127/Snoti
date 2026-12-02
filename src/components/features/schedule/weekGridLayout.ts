import { toDateOnly, toHourKst } from "@/lib/scheduling/format";

// 주별 캘린더(WeekGrid)의 시간 칸 계산 — 화면 코드와 떼어 두어 시간대별로 테스트한다(scripts/test-week-grid.cjs).
type TimedBlock = { startsAt: string; endsAt: string };

// 기본 9~21시를 매시간 단위로 보여주고, 그 주에 더 이른·늦은 일정이 있으면 그만큼 넓힌다 — 예전엔 9~21시로
// 고정이라 밤 10~11시 공부나 아침 8시 수업이 아예 안 보였다(2026-12-02). 빈 새벽까지 늘 그리면 너무 길어서 이렇게 한다.
const DEFAULT_FIRST_HOUR = 9;
const DEFAULT_LAST_HOUR = 21;

export function timeSlotsFor(blocks: { startsAt: string; endsAt: string }[]): number[] {
  // 끝나는 시각까지 보이게 — 밤 9시에 시작해 11시에 끝나는 공부는 22시 칸까지 필요하다.
  const hours = blocks.flatMap((block) => {
    const { first, last } = hourSpanOf(block);
    return [first, last];
  });
  const first = Math.min(DEFAULT_FIRST_HOUR, ...hours);
  const last = Math.max(DEFAULT_LAST_HOUR, ...hours);
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

// 일정이 걸친 시간 칸 범위(시작 날짜 기준) — 14:30~15:30이면 14·15시, 끝이 정각(15:00)이면 그 칸은 빼고,
// 0분짜리(마감 표시)는 시작 칸 하나. 자정을 넘기면 그날 23시 칸까지만.
export function hourSpanOf(block: { startsAt: string; endsAt: string }): { first: number; last: number } {
  const first = toHourKst(block.startsAt);
  const endMs = Date.parse(block.endsAt);
  if (endMs <= Date.parse(block.startsAt)) return { first, last: first };
  const lastMoment = new Date(endMs - 1).toISOString();
  const last = toDateOnly(lastMoment) === toDateOnly(block.startsAt) ? toHourKst(lastMoment) : 23;
  return { first, last: Math.max(first, last) };
}

// 한 시간 칸 안의 조각 — 칸 높이를 60분으로 보고 분 단위 위치에 그린다(15분 = 칸의 1/4).
// 예전엔 시작하는 칸 하나를 통째로 칠해서 14~17시 공부가 14시 칸에만 보였고, 14:15~14:45도 1시간처럼 보였다.
export type CellSegment<B extends TimedBlock = TimedBlock> = {
  block: B;
  topFraction: number; // 칸 안에서 시작 위치(0~1)
  bottomFraction: number; // 칸 안에서 끝 위치(0~1)
  startsHere: boolean;
  endsHere: boolean;
};

// 한국 시간은 세계 표준시와 정확히 9시간 차이라, 시각의 "분"은 UTC로 읽어도 같다.
function minuteOf(iso: string): number {
  return new Date(iso).getUTCMinutes();
}

export function segmentsAt<B extends TimedBlock>(blocks: B[], dateIso: string, hour: number): CellSegment<B>[] {
  return blocks
    .filter((block) => toDateOnly(block.startsAt) === dateIso)
    .flatMap((block) => {
      const { first, last } = hourSpanOf(block);
      if (hour < first || hour > last) return [];
      const startsHere = hour === first;
      const endsHere = hour === last;
      const topFraction = startsHere ? minuteOf(block.startsAt) / 60 : 0;
      let bottomFraction = 1;
      if (endsHere) {
        const isZeroLength = Date.parse(block.endsAt) <= Date.parse(block.startsAt);
        const endsSameDay = toDateOnly(new Date(Date.parse(block.endsAt) - 1).toISOString()) === dateIso;
        const endMinute = minuteOf(block.endsAt);
        bottomFraction = isZeroLength ? topFraction : endsSameDay && endMinute > 0 ? endMinute / 60 : 1;
      }
      return [{ block, topFraction, bottomFraction, startsHere, endsHere }];
    });
}

// 하루 종일 일정(가져온 캘린더의 종일 일정 — 한국 시간 0시~다음 날 0시로 저장, ics.ts) — 시간 칸에 그리면
// 0~23시 전체를 덮는 큰 막대가 되고 시간 범위도 0시부터로 늘어나서, 시간 칸 대신 "종일" 줄에 따로 보여준다.
const DAY_MS = 24 * 60 * 60 * 1000;

export function isAllDayBlock(block: TimedBlock): boolean {
  return Date.parse(block.endsAt) - Date.parse(block.startsAt) >= DAY_MS;
}

// 하루 종일 일정이 이 날짜에 걸치는지 — 끝(다음 날 0시)은 포함하지 않는다. 여러 날짜리면 걸친 날마다.
export function allDayCoversDate(block: TimedBlock, dateIso: string): boolean {
  return toDateOnly(block.startsAt) <= dateIso && dateIso < toDateOnly(block.endsAt);
}

// 진짜 하루 종일 일정(공휴일·행사 등 — 과제로 등록된 마감 표시는 화면에서 이미 빠진다)은 그 주에 보이는 가장 이른 칸부터
// 가장 늦은 칸까지 세로 막대로 그린다(2026-12-02). 0~23시 전체로 그리면 시간 범위가 0시부터로 늘어났고,
// 따로 "종일" 줄에 두면 눈에 잘 안 띄었다. 시간 범위(timeSlotsFor)는 하루 종일 일정을 빼고 계산한다.
export function allDaySegmentsAt<B extends TimedBlock>(
  blocks: B[],
  dateIso: string,
  hour: number,
  visibleHours: number[]
): CellSegment<B>[] {
  const first = visibleHours[0];
  const last = visibleHours[visibleHours.length - 1];
  return blocks
    .filter((block) => allDayCoversDate(block, dateIso))
    .map((block) => ({
      block,
      topFraction: 0,
      bottomFraction: 1,
      startsHere: hour === first,
      endsHere: hour === last,
    }));
}
