"use client";

import { useRouter } from "next/navigation";
import type { ScheduleBlockTone } from "@/components/features/schedule/mockScheduleBlocks";

type TodayItem = {
  time: string;
  title: string;
  subtitle: string;
  tone: ScheduleBlockTone;
  href?: string;
};

const TONE_CARD_STYLES: Record<ScheduleBlockTone, { bg: string; time: string }> = {
  class: { bg: "bg-amber-50", time: "text-amber-600" },
  routine: { bg: "bg-emerald-50", time: "text-emerald-600" },
  study: { bg: "bg-sky-50", time: "text-sky-600" },
  personal: { bg: "bg-violet-50", time: "text-violet-600" },
};

const TODAY_ITEMS: TodayItem[] = [
  { time: "14:00", title: "미적분 II", subtitle: "수업 직후 과제 확인", tone: "class" },
  { time: "15:00", title: "강독 책 빌리기", subtitle: "정기 할 일", tone: "routine" },
  {
    time: "16:00",
    title: "자료구조 과제 1차",
    subtitle: "40분 · AI 배치",
    tone: "study",
    href: "/focus",
  },
  { time: "19:30", title: "저녁 약속", subtitle: "개인 일정", tone: "personal" },
];

export function TodaySchedule() {
  const router = useRouter();

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-slate-500">오늘의 시간</p>
      {TODAY_ITEMS.map((item) => {
        const style = TONE_CARD_STYLES[item.tone];
        const row = (
          <div className={`flex items-center gap-4 rounded-2xl ${style.bg} p-4`}>
            <span className={`w-14 shrink-0 text-sm font-bold ${style.time}`}>
              {item.time}
            </span>
            <span className="flex flex-col">
              <span className="text-base font-bold text-slate-900">
                {item.title}
              </span>
              <span className="text-sm text-slate-500">{item.subtitle}</span>
            </span>
          </div>
        );

        if (!item.href) {
          return <div key={item.title}>{row}</div>;
        }

        return (
          <button
            key={item.title}
            type="button"
            onClick={() => router.push(item.href!)}
            className="text-left"
          >
            {row}
          </button>
        );
      })}
    </div>
  );
}
