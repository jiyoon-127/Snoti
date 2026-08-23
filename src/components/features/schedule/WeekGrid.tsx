import { TONE_GRID_STYLES } from "@/components/features/schedule/toneStyles";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { toDateOnly, toHourKst, type WeekDayInfo } from "@/lib/scheduling/format";

// 대표 시간대 9~21시를 매시간 단위로 보여준다 (그 주에 실제 존재하는 시간대만 계산하는 대신,
// 디자인이 깨지지 않는 선에서 단순하게 넓은 고정 범위를 쓰기로 함)
const TIME_SLOTS = Array.from({ length: 13 }, (_, index) => 9 + index);

function findBlock(
  blocks: UiScheduleBlock[],
  dateIso: string,
  hour: number
): UiScheduleBlock | undefined {
  return blocks.find(
    (block) => toDateOnly(block.startsAt) === dateIso && toHourKst(block.startsAt) === hour
  );
}

function GridCell({
  block,
  onSelect,
}: {
  block: UiScheduleBlock | undefined;
  onSelect: (block: UiScheduleBlock) => void;
}) {
  if (!block) return <div className="h-7" />;

  const style = TONE_GRID_STYLES[block.tone];
  const classes = `block w-full truncate rounded-md border-l-4 ${style.border} ${style.bg} ${style.text} px-2 py-1 text-left text-xs font-semibold`;
  const shortLabel = block.title.slice(0, 2);

  if (block.tone !== "study") {
    return <div className={classes}>{shortLabel}</div>;
  }

  return (
    <button type="button" onClick={() => onSelect(block)} className={classes}>
      {shortLabel}
    </button>
  );
}

export function WeekGrid({
  weekDays,
  blocks,
  onSelectBlock,
}: {
  weekDays: WeekDayInfo[];
  blocks: UiScheduleBlock[];
  onSelectBlock: (block: UiScheduleBlock) => void;
}) {
  return (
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
              {weekDays.map((day) => (
                <div key={day.dateIso} className="flex-1">
                  <GridCell
                    block={findBlock(blocks, day.dateIso, hour)}
                    onSelect={onSelectBlock}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
