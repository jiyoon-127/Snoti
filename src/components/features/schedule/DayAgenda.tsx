import { TONE_CARD_STYLES } from "@/components/features/schedule/toneStyles";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";

function formatTimeKst(iso: string): string {
  return new Date(iso).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  });
}

export function DayAgenda({
  items,
  onSelectBlock,
}: {
  items: UiScheduleBlock[];
  onSelectBlock: (block: UiScheduleBlock) => void;
}) {
  if (items.length === 0) {
    return <p className="px-1 text-sm text-slate-400 dark:text-slate-500">오늘은 등록된 일정이 없어요</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {items.map((item) => {
        const style = TONE_CARD_STYLES[item.tone];
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectBlock(item)}
            className={`flex items-center gap-4 rounded-xl ${style.bg} p-4 text-left`}
          >
            <span className={`w-14 shrink-0 text-sm font-semibold ${style.time}`}>
              {formatTimeKst(item.startsAt)}
            </span>
            <span className="text-base text-slate-700 dark:text-slate-200">{item.title}</span>
          </button>
        );
      })}
    </div>
  );
}
