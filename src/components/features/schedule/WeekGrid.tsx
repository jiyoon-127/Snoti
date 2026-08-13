import {
  TIME_SLOTS,
  TONE_STYLES,
  WEEK_DAYS,
  getBlocksByDayAndTime,
  type ScheduleBlock,
} from "@/components/features/schedule/mockScheduleBlocks";

function GridCell({
  block,
  onSelect,
}: {
  block: ScheduleBlock | undefined;
  onSelect: (block: ScheduleBlock) => void;
}) {
  if (!block) return <div className="h-7" />;

  const style = TONE_STYLES[block.tone];
  const classes = `block w-full truncate rounded-md border-l-4 ${style.border} ${style.bg} ${style.text} px-2 py-1 text-left text-xs font-semibold`;

  if (block.tone !== "study") {
    return <div className={classes}>{block.shortLabel}</div>;
  }

  return (
    <button type="button" onClick={() => onSelect(block)} className={classes}>
      {block.shortLabel}
    </button>
  );
}

export function WeekGrid({
  onSelectBlock,
}: {
  onSelectBlock: (block: ScheduleBlock) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[320px]">
        <div className="flex">
          <div className="w-8 shrink-0" />
          {WEEK_DAYS.map((day) => (
            <div key={day.label} className="flex-1 text-center">
              <p className="text-xs text-slate-400">{day.label}</p>
              {day.isToday ? (
                <span className="mx-auto mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-white">
                  {day.date}
                </span>
              ) : (
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {day.date}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-col gap-1.5">
          {TIME_SLOTS.map((time) => (
            <div key={time} className="flex items-center gap-1">
              <div className="w-8 shrink-0 text-xs text-slate-300">{time}</div>
              {WEEK_DAYS.map((_, dayIndex) => (
                <div key={dayIndex} className="flex-1">
                  <GridCell
                    block={getBlocksByDayAndTime(dayIndex, time)}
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
