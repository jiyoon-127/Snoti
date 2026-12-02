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
