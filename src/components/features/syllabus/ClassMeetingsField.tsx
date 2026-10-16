"use client";

import { useState } from "react";
import { CheckIcon, PencilIcon, XIcon } from "@/components/ui/icons";
import { TimeSelect } from "@/components/ui/TimeSelect";
import type { ClassMeeting } from "@/components/features/syllabus/course";

const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

// KAIST 한 교시 기준(75분) 기본값 — defaultDurationMinutes가 안 넘어오면(과거 호출부 등) 이걸 쓴다.
const FALLBACK_MEETING_DURATION_MINUTES = 75;

function createEmptyMeeting(durationMinutes: number): ClassMeeting {
  return { weekday: 1, startTime: "09:00", endTime: addMinutesToTime("09:00", durationMinutes) };
}

// "+ 시간 추가"를 눌렀을 때 — 같은 과목은 보통 요일만 다르고 시간대는 비슷한 경우가 많아서
// (예: 월 13시 수업이면 수 13시도 많다), 매번 "월요일 09:00" 기본값으로 리셋되는 대신 바로
// 전에 입력해둔 요일·시간을 그대로 복사해서 보여준다 — 사용자는 요일만 바꾸면 되게끔.
// 첫 번째로 추가하는 경우(기존 항목이 없음)에는 기존 기본값을 그대로 쓴다.
function nextMeetingTemplate(existing: ClassMeeting[], durationMinutes: number): ClassMeeting {
  const last = existing[existing.length - 1];
  return last ? { ...last } : createEmptyMeeting(durationMinutes);
}

// 수업 시간을 저장하는 화면들(semester/setup, semester/review, 과목 상세)이 "사용자가 방금
// 설정한 수업 길이"를 profiles.preferred_class_duration_minutes에 기록할 때 같이 쓴다.
export function lastMeetingDurationMinutes(meetings: ClassMeeting[]): number | null {
  const last = meetings[meetings.length - 1];
  if (!last) return null;
  const [startHours, startMinutes] = last.startTime.split(":").map(Number);
  const [endHours, endMinutes] = last.endTime.split(":").map(Number);
  const duration = endHours * 60 + endMinutes - (startHours * 60 + startMinutes);
  return duration > 0 ? duration : null;
}

// "HH:mm"에 분을 더한다. 자정을 넘어가면(예: 밤 11시 수업) 그날 23:55로 잘라서, 시작 시각보다
// 앞선 이상한 종료 시각(다음날 새벽)이 자동으로 채워지는 걸 막는다 — 그런 경우는 드물어서 사용자가
// 직접 고치면 된다.
function addMinutesToTime(time: string, minutesToAdd: number): string {
  const [hours, minutes] = time.split(":").map(Number);
  const total = hours * 60 + minutes + minutesToAdd;
  if (total >= 24 * 60) return "23:55";
  const nextHours = Math.floor(total / 60);
  const nextMinutes = total % 60;
  return `${String(nextHours).padStart(2, "0")}:${String(nextMinutes).padStart(2, "0")}`;
}

export function ClassMeetingsField({
  meetings,
  onChange,
  needsReview = false,
  alwaysEditing = false,
  defaultDurationMinutes = FALLBACK_MEETING_DURATION_MINUTES,
  showToggle = true,
  label = "수업 시간",
}: {
  meetings: ClassMeeting[];
  onChange: (next: ClassMeeting[]) => void;
  needsReview?: boolean;
  // EditableField와 같은 목적 — 연필→체크 없이 처음부터 편집 폼을 보여주고, 바꿀 때마다 바로 onChange한다.
  alwaysEditing?: boolean;
  // 새 수업 시간을 추가하거나 시작 시각을 바꿨을 때 끝 시각을 자동으로 채워주는 길이(분).
  // 호출하는 쪽에서 profiles.preferred_class_duration_minutes(사용자가 마지막으로 설정한 길이)를
  // 넘겨주면, 매번 75분으로 리셋되지 않고 사용자 습관에 맞춰 개인화된다.
  defaultDurationMinutes?: number;
  // false면(alwaysEditing이 false여도) 이 칸 자체의 연필/체크 버튼을 안 보여준다 — 바깥(페이지
  // 전체)의 "수정하기/저장하기" 토글이 alwaysEditing 값을 직접 넘겨줘서 편집 가능 여부를 정할 때 쓴다.
  showToggle?: boolean;
  // 과목 "수업 시간"이 아니라 정기 일정처럼 다른 맥락에서 쓸 때 라벨을 바꿀 수 있게 한다(예: "시간").
  label?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ClassMeeting[]>(meetings);

  // 새 수업 시간을 추가할 때 요일을 여러 개 동시에 고를 수 있게 하는 입력칸 — 같은 시간대를
  // 여러 요일에 한 번에 넣을 수 있어서(예: 월/수/금 13:00-14:15), 요일마다 따로 "+ 추가"를
  // 누를 필요가 없다. 시간은 전에 입력해둔 마지막 시간을 기본값으로 이어서 쓴다.
  const [pendingWeekdays, setPendingWeekdays] = useState<Set<number>>(() => new Set());
  const [pendingMeeting, setPendingMeeting] = useState<ClassMeeting>(() =>
    nextMeetingTemplate(meetings, defaultDurationMinutes)
  );

  function togglePendingWeekday(weekday: number) {
    setPendingWeekdays((current) => {
      const next = new Set(current);
      if (next.has(weekday)) {
        next.delete(weekday);
      } else {
        next.add(weekday);
      }
      return next;
    });
  }

  function commit() {
    onChange(draft);
    setEditing(false);
  }

  function startEditing() {
    setDraft(meetings);
    setEditing(true);
  }

  function updateMeeting(index: number, patch: Partial<ClassMeeting>) {
    if (alwaysEditing) {
      onChange(meetings.map((meeting, i) => (i === index ? { ...meeting, ...patch } : meeting)));
      return;
    }
    setDraft((current) =>
      current.map((meeting, i) => (i === index ? { ...meeting, ...patch } : meeting))
    );
  }

  function removeMeeting(index: number) {
    if (alwaysEditing) {
      onChange(meetings.filter((_, i) => i !== index));
      return;
    }
    setDraft((current) => current.filter((_, i) => i !== index));
  }

  // 선택해둔 요일들 각각에, 지금 입력한 시간으로 수업 시간을 한 번에 추가한다.
  function addPendingMeetings() {
    if (pendingWeekdays.size === 0) return;
    const newMeetings = Array.from(pendingWeekdays)
      .sort((a, b) => a - b)
      .map((weekday) => ({ ...pendingMeeting, weekday }));

    if (alwaysEditing) {
      onChange([...meetings, ...newMeetings]);
    } else {
      setDraft((current) => [...current, ...newMeetings]);
    }
    setPendingWeekdays(new Set());
  }

  const isEditingView = alwaysEditing || editing;
  const visibleMeetings = isEditingView && !alwaysEditing ? draft : meetings;

  return (
    <div
      className={
        needsReview
          ? "rounded-xl border border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4"
          : "rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
      }
    >
      <div className="flex items-center justify-between">
        <span
          className={needsReview ? "text-sm text-amber-600 dark:text-amber-400" : "text-sm text-slate-400 dark:text-slate-500"}
        >
          {label}{needsReview ? " · 확인 필요" : ""}
        </span>
        {!alwaysEditing && showToggle && (
          <button
            type="button"
            onClick={() => (editing ? commit() : startEditing())}
            className={needsReview ? "text-amber-500" : "text-sky-500 dark:text-sky-400"}
            aria-label={editing ? `${label} 저장` : `${label} 수정`}
          >
            {editing ? (
              <CheckIcon className="h-4 w-4" />
            ) : (
              <PencilIcon className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {!isEditingView && visibleMeetings.length === 0 && (
        <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">등록된 {label}이 없어요</p>
      )}

      {/* 요일을 고르기만 하고 "+ 추가" 버튼을 안 눌러서 저장이 안 되는 혼동이 있었다 — 아직
          하나도 등록 안 된 상태에서 편집 중이면, 요일을 고른 다음 꼭 저 버튼까지 눌러야
          한다는 걸 미리 알려준다. */}
      {isEditingView && visibleMeetings.length === 0 && (
        <p className="mt-2 text-sm text-amber-600 dark:text-amber-400">
          요일을 고르고 아래 &quot;+ {label} 추가&quot; 버튼까지 눌러야 저장돼요
        </p>
      )}

      <div className="mt-3 flex flex-col gap-2">
        {visibleMeetings.map((meeting, index) => (
          <div key={index} className="rounded-xl bg-white dark:bg-slate-900 p-3 shadow-sm">
            {isEditingView ? (
              <div className="flex flex-col gap-2">
                <div className="flex gap-1">
                  {WEEKDAY_LABELS.map((label, weekday) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => updateMeeting(index, { weekday })}
                      className={
                        meeting.weekday === weekday
                          ? "flex-1 rounded-lg bg-sky-500 py-1.5 text-xs font-bold text-white"
                          : "flex-1 rounded-lg bg-slate-100 dark:bg-slate-800 py-1.5 text-xs text-slate-500 dark:text-slate-400"
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <TimeSelect
                    value={meeting.startTime}
                    onChange={(next) =>
                      // 시작 시각을 바꾸면 종료 시각도 일단 기본 길이만큼 뒤로 자동으로 맞춰준다 —
                      // 그 다음 종료 시각 칸은 그대로 두니 사용자가 원하면 바로 고칠 수 있다.
                      updateMeeting(index, {
                        startTime: next,
                        endTime: addMinutesToTime(next, defaultDurationMinutes),
                      })
                    }
                  />
                  <span className="text-slate-400 dark:text-slate-500">—</span>
                  <TimeSelect
                    value={meeting.endTime}
                    onChange={(next) => updateMeeting(index, { endTime: next })}
                  />
                  <button
                    type="button"
                    onClick={() => removeMeeting(index)}
                    aria-label={`이 ${label} 삭제`}
                    className="shrink-0 text-slate-300 dark:text-slate-600"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                {WEEKDAY_LABELS[meeting.weekday]}요일 {meeting.startTime} — {meeting.endTime}
              </p>
            )}
          </div>
        ))}
      </div>

      {isEditingView && (
        <div className="mt-2 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-3">
          <p className="text-xs text-slate-400 dark:text-slate-500">
            요일을 여러 개 고르면 같은 시간으로 한 번에 추가돼요
          </p>
          <div className="mt-2 flex gap-1">
            {WEEKDAY_LABELS.map((weekdayLabel, weekday) => (
              <button
                key={weekdayLabel}
                type="button"
                onClick={() => togglePendingWeekday(weekday)}
                className={
                  pendingWeekdays.has(weekday)
                    ? "flex-1 rounded-lg bg-sky-500 py-1.5 text-xs font-bold text-white"
                    : "flex-1 rounded-lg bg-slate-100 dark:bg-slate-800 py-1.5 text-xs text-slate-500 dark:text-slate-400"
                }
              >
                {weekdayLabel}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <TimeSelect
              value={pendingMeeting.startTime}
              onChange={(next) =>
                setPendingMeeting((current) => ({
                  ...current,
                  startTime: next,
                  endTime: addMinutesToTime(next, defaultDurationMinutes),
                }))
              }
            />
            <span className="text-slate-400 dark:text-slate-500">—</span>
            <TimeSelect
              value={pendingMeeting.endTime}
              onChange={(next) => setPendingMeeting((current) => ({ ...current, endTime: next }))}
            />
          </div>
          <button
            type="button"
            onClick={addPendingMeetings}
            disabled={pendingWeekdays.size === 0}
            className="mt-2 w-full rounded-lg bg-sky-500 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            + {label} 추가{pendingWeekdays.size > 0 ? ` (${pendingWeekdays.size}개 요일)` : ""}
          </button>
        </div>
      )}
    </div>
  );
}
