"use client";

import { useRouter } from "next/navigation";
import { CalendarIcon, SparkleIcon } from "@/components/ui/icons";
import { toMinutes, withCourseBracket, scheduleBlockDisplayTitle } from "@/lib/scheduling/format";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";
import type { TodayAssignmentDeadline } from "@/lib/supabase/todayDeadlines";

const CALENDAR_ROUTE = "/home/calendar";
// 과제 마감을 타임라인에 보여줄 때, "마감 시각 1시간 전 ~ 마감 시각"을 하나의 줄로 표시한다
// (실제 schedule_blocks가 아니라 화면 표시용으로 만든 가짜 구간).
const DEADLINE_DISPLAY_SPAN_MINUTES = 60;

const CATEGORY_LABELS: Record<UiScheduleBlock["tone"], string> = {
  class: "전공",
  study: "공부",
  personal: "개인 일정",
  routine: "정기 할 일",
};

type TimelineEntry = {
  id: string;
  sortKey: string; // 정렬용 ISO
  timeLabel: string; // "09:00"
  endTimeLabel: string; // "10:30"
  title: string;
  categoryLabel: string;
  isDeadline: boolean;
  isPast: boolean;
  href?: string;
};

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
    title: withCourseBracket(item.courseName, item.title),
    minutes: String(minutes),
  });
  return `/focus?${params.toString()}`;
}

function minutesToTimeLabel(totalMinutes: number): string {
  const clamped = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function timeLabelToMinutes(time: string): number {
  const [hh, mm] = time.split(":").map(Number);
  return hh * 60 + mm;
}

function buildTimeline(
  items: UiScheduleBlock[],
  deadlines: TodayAssignmentDeadline[],
  nowMinutes: number
): TimelineEntry[] {
  const entries: TimelineEntry[] = items.map((item) => ({
    id: item.id,
    sortKey: item.startsAt,
    timeLabel: formatTimeKst(item.startsAt),
    endTimeLabel: formatTimeKst(item.endsAt),
    title: scheduleBlockDisplayTitle(item),
    categoryLabel: CATEGORY_LABELS[item.tone],
    isDeadline: false,
    isPast: new Date(item.endsAt).getTime() < Date.now(),
    href: item.tone === "study" ? focusHref(item) : undefined,
  }));

  // 이미 그 과제를 가리키는 실제 schedule_blocks 항목이 오늘 타임라인에 있으면(예: KLMS에서
  // 가져오자마자 자동으로 과제 등록된 경우, 그 블록 자체가 마감 시각까지를 나타낸다) 중복으로
  // "과제 마감 —" 줄을 또 안 만든다.
  const assignmentIdsAlreadyShown = new Set(
    items.map((item) => item.assignmentId).filter((id): id is string => Boolean(id))
  );

  for (const deadline of deadlines) {
    if (assignmentIdsAlreadyShown.has(deadline.id)) continue;
    const dueMinutes = timeLabelToMinutes(deadline.dueTime);
    const startMinutes = dueMinutes - DEADLINE_DISPLAY_SPAN_MINUTES;
    entries.push({
      id: `deadline-${deadline.id}`,
      sortKey: minutesToTimeLabel(startMinutes),
      timeLabel: minutesToTimeLabel(startMinutes),
      endTimeLabel: deadline.dueTime,
      title: `과제 마감 — ${withCourseBracket(deadline.courseName, deadline.title)}`,
      categoryLabel: "과제",
      isDeadline: true,
      isPast: dueMinutes < nowMinutes,
    });
  }

  entries.sort((a, b) => {
    const startCompare = a.sortKey.localeCompare(b.sortKey);
    if (startCompare !== 0) return startCompare;
    // 시작 시각이 같으면(예: 18시 수업 3시간짜리 vs 18시 마감인 순간적인 개인 일정) 더 일찍
    // 끝나는 쪽을 먼저 보여준다 — 안 그러면 원래 불러온 순서가 그대로 남아서, 금방 끝나는
    // 일정이 긴 일정보다 아래에 있는 것처럼 보이는 문제가 있었다.
    return a.endTimeLabel.localeCompare(b.endTimeLabel);
  });
  return entries;
}

function EntryRow({
  entry,
  isNext,
  onSelect,
}: {
  entry: TimelineEntry;
  isNext: boolean;
  onSelect?: () => void;
}) {
  // past(지난 일정) < next(바로 다음 일정 — 한 번에 하나만) < deadline(안 지난 과제 마감) < normal(나머지 예정된 일정)
  const state = entry.isPast ? "past" : isNext ? "next" : entry.isDeadline ? "deadline" : "normal";
  const borderClass =
    state === "past"
      ? "border-slate-200 dark:border-slate-700"
      : state === "next"
        ? "border-sky-400"
        : state === "deadline"
          ? "border-amber-400"
          : "border-slate-200 dark:border-slate-700";
  const timeClass =
    state === "past"
      ? "text-slate-300 dark:text-slate-600"
      : state === "next"
        ? "text-sky-600 dark:text-sky-400"
        : state === "deadline"
          ? "text-amber-600 dark:text-amber-400"
          : "text-slate-900 dark:text-slate-50";
  const titleClass =
    state === "past"
      ? "text-slate-400 dark:text-slate-500"
      : "text-slate-900 dark:text-slate-50";
  const subtitleClass = state === "past" ? "text-slate-300 dark:text-slate-600" : "text-slate-400 dark:text-slate-500";

  const row = (
    <div className={`flex items-center gap-3 border-l-4 ${borderClass} py-2.5 pl-3`}>
      <span className={`w-12 shrink-0 text-sm font-bold ${timeClass}`}>{entry.timeLabel}</span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-bold ${titleClass}`}>{entry.title}</p>
        <p className={`mt-0.5 flex items-center gap-1.5 text-xs ${subtitleClass}`}>
          {entry.categoryLabel} · {entry.endTimeLabel}까지
        </p>
      </div>
    </div>
  );

  if (!onSelect) return row;

  return (
    <button type="button" onClick={onSelect} className="text-left">
      {row}
    </button>
  );
}

export function TodaySchedule({
  items,
  deadlines = [],
  rightAction,
}: {
  items: UiScheduleBlock[];
  deadlines?: TodayAssignmentDeadline[];
  // "시험 계획" 바로가기처럼, 이 섹션 헤더에 "캘린더" 버튼과 나란히 붙일 보조 버튼 — 혼자
  // 따로 한 줄 차지하면 그 줄만 위아래 여백이 붕 떠 보인다는 피드백으로, 같은 줄에 묶었다.
  rightAction?: React.ReactNode;
}) {
  const router = useRouter();
  const openCalendar = () => router.push(CALENDAR_ROUTE);

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const timeline = buildTimeline(items, deadlines, nowMinutes);
  const nextEntry = timeline.find((entry) => !entry.isPast) ?? null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">오늘의 일정</p>
        <div className="flex items-center gap-2">
          {rightAction}
          <button
            type="button"
            onClick={openCalendar}
            aria-label="캘린더 보기"
            className="flex items-center gap-1 rounded-full bg-sky-50 dark:bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-600 dark:text-sky-400"
          >
            <CalendarIcon className="h-4 w-4" />
            캘린더
          </button>
        </div>
      </div>

      {nextEntry && (
        <div className="rounded-xl bg-sky-500 p-4 text-white">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-100">
            <SparkleIcon className="h-3.5 w-3.5" />
            다음 일정
          </p>
          <p className="mt-1 text-sm font-bold">{nextEntry.title}</p>
          <p className="mt-1 flex items-center gap-2 text-sm text-sky-100">
            {nextEntry.isDeadline
              ? `${nextEntry.endTimeLabel}까지`
              : `${nextEntry.timeLabel} - ${nextEntry.endTimeLabel}`}
          </p>
        </div>
      )}

      {timeline.length === 0 ? (
        <p className="px-1 text-sm text-slate-400 dark:text-slate-500">오늘은 등록된 일정이 없어요</p>
      ) : (
        <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
          {timeline.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              isNext={entry.id === nextEntry?.id}
              onSelect={entry.href ? () => router.push(entry.href!) : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}
