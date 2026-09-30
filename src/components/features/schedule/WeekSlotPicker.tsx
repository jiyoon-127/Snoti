"use client";

import { TONE_GRID_STYLES } from "@/components/features/schedule/toneStyles";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import {
  toDateOnly,
  toHourKst,
  toKstDateTimeIso,
  addMinutesToIso,
  scheduleBlockDisplayTitle,
  type WeekDayInfo,
} from "@/lib/scheduling/format";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";

// WeekGrid와 같은 대표 시간대(9~21시)를 쓴다 — 직접 배치도 결국 같은 캘린더 안에 들어가는 것이므로
// 보이는 범위가 다르면 헷갈린다.
const TIME_SLOTS = Array.from({ length: 13 }, (_, index) => 9 + index);

// dateIso의 startHour부터 durationMinutes만큼이, 이미 있는 blocks 중 하나와도 안 겹치는지 확인한다.
function isSlotFree(
  blocks: UiScheduleBlock[],
  dateIso: string,
  startHour: number,
  durationMinutes: number
): boolean {
  const startsAt = toKstDateTimeIso(dateIso, startHour);
  const endsAt = addMinutesToIso(startsAt, durationMinutes);
  const startMs = new Date(startsAt).getTime();
  const endMs = new Date(endsAt).getTime();
  return !blocks.some((block) => {
    const blockStart = new Date(block.startsAt).getTime();
    const blockEnd = new Date(block.endsAt).getTime();
    return startMs < blockEnd && blockStart < endMs;
  });
}

// 일정 추가(AI 자동 배치의 대안)와 재배치 양쪽에서 쓰는, 탭해서 빈 시간을 직접 고르는 주간 시간표.
// 이미 있는 일정은 참고용으로 그대로 보여주고(탭 불가), 고른 시간 전체(durationMinutes)가 다른
// 일정과 안 겹칠 때만 그 시작 시각을 고를 수 있게 한다.
export function WeekSlotPicker({
  weekDays,
  blocks,
  durationMinutes,
  selectedStartsAt,
  onPick,
  onPrevWeek,
  onNextWeek,
  weekLabel,
}: {
  weekDays: WeekDayInfo[];
  blocks: UiScheduleBlock[];
  durationMinutes: number;
  selectedStartsAt: string | null;
  onPick: (startsAt: string) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  weekLabel: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onPrevWeek}
          aria-label="이전 주"
          className="p-1 text-slate-400 dark:text-slate-500"
        >
          <ChevronLeftIcon className="h-4 w-4" />
        </button>
        <p className="text-sm font-bold text-slate-900 dark:text-slate-50">{weekLabel}</p>
        <button
          type="button"
          onClick={onNextWeek}
          aria-label="다음 주"
          className="p-1 text-slate-400 dark:text-slate-500"
        >
          <ChevronRightIcon className="h-4 w-4" />
        </button>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[320px]">
          <div className="flex">
            <div className="w-8 shrink-0" />
            {weekDays.map((day) => (
              <div key={day.dateIso} className="flex-1 text-center">
                <p className="text-xs text-slate-400 dark:text-slate-500">{day.label}</p>
                {day.isToday ? (
                  <span className="mx-auto mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-white">
                    {day.date}
                  </span>
                ) : (
                  <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-50">
                    {day.date}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-col gap-1.5">
            {TIME_SLOTS.map((hour) => (
              <div key={hour} className="flex items-center gap-1">
                <div className="w-8 shrink-0 text-xs text-slate-300 dark:text-slate-600">{hour}</div>
                {weekDays.map((day) => {
                  const occupied = blocks.find(
                    (block) =>
                      toDateOnly(block.startsAt) === day.dateIso && toHourKst(block.startsAt) === hour
                  );

                  if (occupied) {
                    const style = TONE_GRID_STYLES[occupied.tone];
                    return (
                      <div key={day.dateIso} className="min-w-0 flex-1">
                        <div
                          className={`h-7 w-full truncate rounded-md border-l-4 ${style.border} ${style.bg} ${style.text} px-2 py-1 text-left text-xs font-semibold`}
                        >
                          {scheduleBlockDisplayTitle(occupied)}
                        </div>
                      </div>
                    );
                  }

                  const startsAt = toKstDateTimeIso(day.dateIso, hour);
                  const free = isSlotFree(blocks, day.dateIso, hour, durationMinutes);
                  const selected = selectedStartsAt === startsAt;

                  return (
                    <div key={day.dateIso} className="min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={!free}
                        onClick={() => onPick(startsAt)}
                        aria-label={`${day.label}요일 ${hour}시에 배치`}
                        className={
                          selected
                            ? "h-7 w-full rounded-md bg-sky-500"
                            : free
                              ? "h-7 w-full rounded-md border border-dashed border-sky-200 dark:border-sky-500/30"
                              : "h-7 w-full rounded-md bg-slate-50 dark:bg-slate-800/50"
                        }
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
