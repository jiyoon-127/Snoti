import { TONE_CARD_STYLES, TONE_SUBTITLES } from "@/components/features/schedule/toneStyles";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import { scheduleBlockDisplayTitle } from "@/lib/scheduling/format";
import { DeletedScheduleCard, type DeletedCalendarBlock } from "@/components/features/schedule/DeletedScheduleCard";

const DOT_COLORS: Record<UiScheduleBlock["tone"], string> = {
  class: "bg-amber-400",
  study: "bg-sky-400",
  personal: "bg-sky-400",
  routine: "bg-emerald-400",
};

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
  deletedItems = [],
  restoringIds = new Set(),
  onUndo = () => {},
}: {
  items: UiScheduleBlock[];
  onSelectBlock: (block: UiScheduleBlock) => void;
  deletedItems?: DeletedCalendarBlock[];
  restoringIds?: Set<string>;
  onUndo?: (id: string) => void;
}) {
  const deletedIds = new Set(deletedItems.map((item) => item.id));
  const timeline: (UiScheduleBlock | DeletedCalendarBlock)[] = [
    ...items.filter((item) => !deletedIds.has(item.id)), ...deletedItems,
  ].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  if (timeline.length === 0) {
    return <p className="px-1 text-sm text-slate-400 dark:text-slate-500">오늘은 등록된 일정이 없어요</p>;
  }

  return (
    <div className="flex flex-col">
      {timeline.map((item, index) => {
        if ("deletionId" in item) return <DeletedScheduleCard key={item.id} block={item}
          restoring={restoringIds.has(item.deletionId)} onUndo={onUndo} />;
        const style = TONE_CARD_STYLES[item.tone];
        const dotColor = DOT_COLORS[item.tone];
        const subtitle = TONE_SUBTITLES[item.tone];
        const isFirst = index === 0;
        const isLast = index === timeline.length - 1;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectBlock(item)}
            className="flex items-stretch gap-3 text-left"
          >
            {/* 시간 라벨도 점과 똑같은 flex-1/내용/flex-1 구조로 가운데를 맞춰서, 점 옆에 바로 붙게 한다 */}
            <span className="flex w-12 shrink-0 flex-col items-end">
              <span className="flex-1" />
              <span className={`text-right text-sm font-semibold ${style.time}`}>
                {formatTimeKst(item.startsAt)}
              </span>
              <span className="flex-1" />
            </span>

            {/* 시간 축 — 위/아래 선분이 flex-1로 늘어나서 카드 높이가 달라도 항상 이어져 보인다 */}
            <span className="flex w-3 shrink-0 flex-col items-center">
              <span className={`w-px flex-1 ${isFirst ? "bg-transparent" : "bg-slate-200 dark:bg-slate-700"}`} />
              <span className={`my-1 h-2.5 w-2.5 shrink-0 rounded-full ${dotColor}`} />
              <span className={`w-px flex-1 ${isLast ? "bg-transparent" : "bg-slate-200 dark:bg-slate-700"}`} />
            </span>

            <span className={`mb-3 flex-1 rounded-xl ${style.bg} p-4`}>
              <span className="block text-base font-bold text-slate-900 dark:text-slate-50">
                {scheduleBlockDisplayTitle(item)}
              </span>
              <span className="block text-sm text-slate-500 dark:text-slate-400">
                {/* 시작과 끝이 같은 일정(가져온 캘린더의 마감 시각 등)은 "까지" 대신 "마감"으로 쓴다. */}
                {subtitle} · {formatTimeKst(item.endsAt)}
                {Date.parse(item.startsAt) === Date.parse(item.endsAt) ? " 마감" : "까지"}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
