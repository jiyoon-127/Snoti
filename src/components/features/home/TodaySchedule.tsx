"use client";

import { useRouter } from "next/navigation";
import { TONE_CARD_STYLES, TONE_SUBTITLES } from "@/components/features/schedule/toneStyles";
import { CalendarIcon } from "@/components/ui/icons";
import { toMinutes } from "@/lib/scheduling/format";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";

const CALENDAR_ROUTE = "/home/calendar";

function formatTimeKst(iso: string): string {
  return new Date(iso).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  });
}

// study 블록은 /focus로 이동시키되, 어떤 schedule_block인지 알 수 있게 blockId를 꼭 담는다
// (명세서 #4 집중 모드에서 이 값을 그대로 사용함)
function focusHref(item: UiScheduleBlock): string {
  const minutes = toMinutes(item.startsAt, item.endsAt);
  const params = new URLSearchParams({
    blockId: item.id,
    title: item.title,
    minutes: String(minutes),
  });
  return `/focus?${params.toString()}`;
}

function SectionHeader({ onOpenCalendar }: { onOpenCalendar: () => void }) {
  return (
    <div className="flex items-center justify-between">
      <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">오늘의 일정</p>
      <button
        type="button"
        onClick={onOpenCalendar}
        aria-label="캘린더 보기"
        className="flex items-center gap-1 rounded-full bg-sky-50 dark:bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-600 dark:text-sky-400"
      >
        <CalendarIcon className="h-4 w-4" />
        캘린더
      </button>
    </div>
  );
}

export function TodaySchedule({ items }: { items: UiScheduleBlock[] }) {
  const router = useRouter();
  const openCalendar = () => router.push(CALENDAR_ROUTE);

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <SectionHeader onOpenCalendar={openCalendar} />
        <p className="px-1 text-sm text-slate-400 dark:text-slate-500">오늘은 등록된 일정이 없어요</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <SectionHeader onOpenCalendar={openCalendar} />
      {items.map((item) => {
        const style = TONE_CARD_STYLES[item.tone];
        const href = item.tone === "study" ? focusHref(item) : undefined;
        const row = (
          <div className={`flex items-center gap-4 rounded-xl ${style.bg} p-4`}>
            <span className={`w-14 shrink-0 text-sm font-bold ${style.time}`}>
              {formatTimeKst(item.startsAt)}
            </span>
            <span className="flex flex-col">
              <span className="text-base font-bold text-slate-900 dark:text-slate-50">
                {item.title}
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {TONE_SUBTITLES[item.tone]}
              </span>
            </span>
          </div>
        );

        if (!href) {
          return <div key={item.id}>{row}</div>;
        }

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => router.push(href)}
            className="text-left"
          >
            {row}
          </button>
        );
      })}
    </div>
  );
}
