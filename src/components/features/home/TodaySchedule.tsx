"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { loadTodayScheduleBlocks } from "@/lib/supabase/scheduleBlocks";
import type { Database } from "@/lib/supabase/types";

type ScheduleBlockRow = Database["public"]["Tables"]["schedule_blocks"]["Row"];
type ScheduleBlockTone = ScheduleBlockRow["tone"];

const TONE_CARD_STYLES: Record<ScheduleBlockTone, { bg: string; time: string }> = {
  class: { bg: "bg-amber-50", time: "text-amber-600" },
  routine: { bg: "bg-emerald-50", time: "text-emerald-600" },
  study: { bg: "bg-sky-50", time: "text-sky-600" },
  personal: { bg: "bg-violet-50", time: "text-violet-600" },
};

const TONE_SUBTITLES: Record<ScheduleBlockTone, string> = {
  class: "수업",
  routine: "정기 할 일",
  study: "집중 시간",
  personal: "개인 일정",
};

// schedule_blocks.starts_at은 한국 시간(KST) 오프셋이 포함된 문자열이라,
// 사용자의 기기 시간대와 무관하게 항상 서울 기준으로 날짜/시각을 계산한다.
function todayIsoInKst(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  });
}

export function TodaySchedule() {
  const router = useRouter();
  const [blocks, setBlocks] = useState<ScheduleBlockRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const supabase = createClient();
        const rows = await loadTodayScheduleBlocks(supabase, todayIsoInKst());
        setBlocks(rows);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "오늘 일정을 불러오지 못했어요."
        );
      }
    }
    load();
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-slate-500">오늘의 시간</p>

      {error && (
        <div className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-600">
          {error}
        </div>
      )}

      {!error && blocks === null && (
        <p className="px-1 text-sm text-slate-400">불러오는 중...</p>
      )}

      {!error && blocks !== null && blocks.length === 0 && (
        <p className="px-1 text-sm text-slate-400">오늘은 등록된 일정이 없어요</p>
      )}

      {blocks?.map((block) => {
        const style = TONE_CARD_STYLES[block.tone];
        const href = block.tone === "study" ? "/focus" : undefined;
        const row = (
          <div className={`flex items-center gap-4 rounded-2xl ${style.bg} p-4`}>
            <span className={`w-14 shrink-0 text-sm font-bold ${style.time}`}>
              {formatTime(block.starts_at)}
            </span>
            <span className="flex flex-col">
              <span className="text-base font-bold text-slate-900">
                {block.title}
              </span>
              <span className="text-sm text-slate-500">
                {TONE_SUBTITLES[block.tone]}
              </span>
            </span>
          </div>
        );

        if (!href) {
          return <div key={block.id}>{row}</div>;
        }

        return (
          <button
            key={block.id}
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
