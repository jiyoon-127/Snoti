"use client";

import { Fragment } from "react";
import { useRouter } from "next/navigation";
import { CalendarIcon } from "@/components/ui/icons";
import { toMinutes, withCourseBracket, scheduleBlockDisplayTitle } from "@/lib/scheduling/format";
import { isImportedAllDayEvent } from "@/lib/scheduling/placeStudyBlocks";
import type { UiScheduleBlock } from "@/lib/supabase/scheduleBlocks";

const CALENDAR_ROUTE = "/home/calendar";

const CATEGORY_LABELS: Record<UiScheduleBlock["tone"], string> = {
  class: "전공",
  study: "공부",
  personal: "개인 일정",
  routine: "정기 할 일",
};

// 오늘 마감인 과제도 마감 시각 자리에 빨간 "과제 마감" 줄로 끼워 넣는다(시각이 없으면 23:59).
// 10/28에 시간을 쓰는 일정이 아니라 헷갈린다는 이유로 한 번 뺐다가, 마감인 걸 확실히 표시하는
// 조건으로 다시 넣었다(2026-11-18). 시간을 쓰는 일정이 아니라서 파란 "다음 일정" 강조는 받지 않는다.
type TimelineEntry = {
  id: string;
  sortKey: string; // 정렬용 "HH:MM"
  timeLabel: string; // "09:00"
  endTimeLabel: string; // "10:30"
  title: string;
  categoryLabel: string;
  isPast: boolean;
  hasStarted: boolean; // 시작 시각이 지났는지 — 안 지났고(isPast=false) 시작했으면 "지금 진행 중"
  // 외부 캘린더의 하루 종일 일정(공휴일·행사 등) — 표시용일 수 있어 "다음 일정"으로 고르지 않는다.
  isAllDay: boolean;
  isDeadline: boolean;
  href?: string;
};

export type TodayDeadline = { id: string; title: string; courseName: string; dueDate: string; dueTime: string };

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

function buildTimeline(items: UiScheduleBlock[], deadlines: TodayDeadline[]): TimelineEntry[] {
  const entries: TimelineEntry[] = items.map((item) => {
    const isAllDay = isImportedAllDayEvent({
      starts_at: item.startsAt,
      ends_at: item.endsAt,
      calendar_import_id: item.calendarImportId ?? null,
    });
    // 과제에 연결된 0분짜리 일정 = 외부 캘린더에서 가져온 마감 시각 일정을 "과제로 등록"한 것.
    // 등록하면서 종류가 study로 바뀌지만 공부 시간이 아니라 마감이라서 빨간 "과제 마감" 줄로 보여준다.
    if (item.assignmentId && Date.parse(item.startsAt) === Date.parse(item.endsAt)) {
      return {
        id: item.id,
        sortKey: formatTimeKst(item.startsAt),
        timeLabel: formatTimeKst(item.startsAt),
        endTimeLabel: formatTimeKst(item.endsAt),
        title: scheduleBlockDisplayTitle(item),
        categoryLabel: "과제 마감",
        isPast: new Date(item.endsAt).getTime() < Date.now(),
        hasStarted: new Date(item.startsAt).getTime() <= Date.now(),
        isAllDay: false,
        isDeadline: true,
        href: `/assignments/${item.assignmentId}`,
      };
    }
    return {
      id: item.id,
      sortKey: isAllDay ? "00:00" : formatTimeKst(item.startsAt),
      timeLabel: isAllDay ? "종일" : formatTimeKst(item.startsAt),
      endTimeLabel: formatTimeKst(item.endsAt),
      title: scheduleBlockDisplayTitle(item),
      categoryLabel: CATEGORY_LABELS[item.tone],
      isPast: !isAllDay && new Date(item.endsAt).getTime() < Date.now(),
      hasStarted: new Date(item.startsAt).getTime() <= Date.now(),
      isAllDay,
      isDeadline: false,
      href: item.tone === "study" ? focusHref(item) : undefined,
    };
  });

  // 위처럼 이미 그 과제 마감을 나타내는 일정이 있거나, 외부 캘린더(KLMS 등)에서 가져온 일정이 그
  // 과제를 가리키면 마감 줄을 또 만들지 않는다.
  const shownAssignmentIds = new Set(
    items
      .filter((item) => item.assignmentId && (item.calendarImportId || Date.parse(item.startsAt) === Date.parse(item.endsAt)))
      .map((item) => item.assignmentId)
  );
  for (const deadline of deadlines) {
    if (shownAssignmentIds.has(deadline.id)) continue;
    entries.push({
      id: `deadline-${deadline.id}`,
      sortKey: deadline.dueTime,
      timeLabel: deadline.dueTime,
      endTimeLabel: deadline.dueTime,
      title: withCourseBracket(deadline.courseName, deadline.title),
      categoryLabel: "과제 마감",
      isPast: new Date(`${deadline.dueDate}T${deadline.dueTime}:00+09:00`).getTime() < Date.now(),
      hasStarted: new Date(`${deadline.dueDate}T${deadline.dueTime}:00+09:00`).getTime() <= Date.now(),
      isAllDay: false,
      isDeadline: true,
      href: `/assignments/${deadline.id}`,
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
  // past(지난 일정) < next(바로 다음 일정 — 한 번에 하나만) < normal(나머지 예정된 일정).
  // 과제 마감 줄도 시각·세로줄은 다른 일정과 같고, 아래 "과제 마감" 글자만 빨간색이다(지나면 회색).
  const state = entry.isPast ? "past" : isNext ? "next" : "normal";
  const borderClass = state === "next" ? "border-sky-400" : "border-slate-200 dark:border-slate-700";
  const timeClass =
    state === "past"
      ? "text-slate-300 dark:text-slate-600"
      : state === "next"
        ? "text-sky-600 dark:text-sky-400"
        : "text-slate-900 dark:text-slate-50";
  const titleClass =
    state === "past"
      ? "text-slate-400 dark:text-slate-500"
      : "text-slate-900 dark:text-slate-50";
  const subtitleClass = state === "past" ? "text-slate-300 dark:text-slate-600" : "text-slate-400 dark:text-slate-500";
  const deadlineLabelClass = state === "past" ? "" : "font-semibold text-rose-500 dark:text-rose-400";
  const subtitle = entry.isDeadline ? (
    <>
      <span className={deadlineLabelClass}>과제 마감</span> · {entry.timeLabel}까지 제출
    </>
  ) : (
    `${entry.categoryLabel} · ${entry.isAllDay ? "하루 종일" : `${entry.endTimeLabel}까지`}`
  );

  const row = (
    <div className={`flex items-center gap-3 border-l-4 ${borderClass} py-2.5 pl-3`}>
      <span className={`w-12 shrink-0 text-sm font-bold ${timeClass}`}>{entry.timeLabel}</span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-bold ${titleClass}`}>{entry.title}</p>
        <p className={`mt-0.5 flex items-center gap-1.5 text-xs ${subtitleClass}`}>
          {subtitle}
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

// 진행 중인 일정이 없을 때 "지금은 여기" 위치를 알려주는 파란 선 — 왼쪽 세로줄 자리에 점을 찍는다.
function NowLine() {
  return (
    <div aria-label="지금" className="relative h-0.5 bg-sky-400">
      <span className="absolute -top-[3px] left-0 h-2 w-2 rounded-full bg-sky-400" />
    </div>
  );
}

export function TodaySchedule({
  items,
  deadlines = [],
  rightAction,
}: {
  items: UiScheduleBlock[];
  deadlines?: TodayDeadline[];
  // "시험 계획" 바로가기처럼, 이 섹션 헤더에 "캘린더" 버튼과 나란히 붙일 보조 버튼 — 혼자
  // 따로 한 줄 차지하면 그 줄만 위아래 여백이 붕 떠 보인다는 피드백으로, 같은 줄에 묶었다.
  rightAction?: React.ReactNode;
}) {
  const router = useRouter();
  const openCalendar = () => router.push(CALENDAR_ROUTE);

  const timeline = buildTimeline(items, deadlines);
  // 지금 진행 중인 일정 한 줄만 파란색으로 강조한다. 진행 중인 게 없으면(일정 사이 빈 시간) 줄을
  // 강조하지 않고, 지난 일정과 다음 일정 사이에 파란 "지금" 선만 긋는다 — 예전엔 다음 일정을 강조해서
  // 지금 하고 있는 일정처럼 보였다. (예전엔 목록 위 큰 하늘색 "다음 일정" 카드도 있었는데 뺐다.)
  const nextEntry =
    timeline.find((entry) => !entry.isPast && entry.hasStarted && !entry.isAllDay && !entry.isDeadline) ?? null;
  const nowLineIndex = nextEntry || timeline.every((entry) => entry.isAllDay)
    ? -1
    : (() => {
        const index = timeline.findIndex((entry) => !entry.isAllDay && !entry.hasStarted);
        return index === -1 ? timeline.length : index;
      })();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between" data-tutorial="schedule">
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

      {timeline.length === 0 ? (
        <p className="px-1 text-sm text-slate-400 dark:text-slate-500">오늘은 등록된 일정이 없어요</p>
      ) : (
        <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
          {timeline.map((entry, index) => (
            <Fragment key={entry.id}>
              {index === nowLineIndex && <NowLine />}
              <EntryRow
                entry={entry}
                isNext={entry.id === nextEntry?.id}
                onSelect={entry.href ? () => router.push(entry.href!) : undefined}
              />
            </Fragment>
          ))}
          {nowLineIndex === timeline.length && <NowLine />}
        </div>
      )}
    </div>
  );
}
