"use client";

import { useState } from "react";
import { CheckIcon, PencilIcon, XIcon } from "@/components/ui/icons";
import type { ClassMeeting } from "@/components/features/syllabus/course";

const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

const DEFAULT_MEETING_DURATION_MINUTES = 90;
const TIME_STEP_SECONDS = 5 * 60; // <input type="time">의 분 단위를 5분 간격으로 제한한다.

function createEmptyMeeting(): ClassMeeting {
  return { weekday: 1, startTime: "09:00", endTime: addMinutesToTime("09:00", DEFAULT_MEETING_DURATION_MINUTES) };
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
}: {
  meetings: ClassMeeting[];
  onChange: (next: ClassMeeting[]) => void;
  needsReview?: boolean;
  // EditableField와 같은 목적 — 연필→체크 없이 처음부터 편집 폼을 보여주고, 바꿀 때마다 바로 onChange한다.
  alwaysEditing?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ClassMeeting[]>(meetings);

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

  function addMeeting() {
    if (alwaysEditing) {
      onChange([...meetings, createEmptyMeeting()]);
      return;
    }
    setDraft((current) => [...current, createEmptyMeeting()]);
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
          수업 시간{needsReview ? " · 확인 필요" : ""}
        </span>
        {!alwaysEditing && (
          <button
            type="button"
            onClick={() => (editing ? commit() : startEditing())}
            className={needsReview ? "text-amber-500" : "text-sky-500 dark:text-sky-400"}
            aria-label={editing ? "수업 시간 저장" : "수업 시간 수정"}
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
        <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">등록된 수업 시간이 없어요</p>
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
                  <input
                    type="time"
                    step={TIME_STEP_SECONDS}
                    value={meeting.startTime}
                    onChange={(event) =>
                      // 시작 시각을 바꾸면 종료 시각도 일단 1시간 30분 뒤로 자동으로 맞춰준다 —
                      // 그 다음 종료 시각 칸은 그대로 두니 사용자가 원하면 바로 고칠 수 있다.
                      updateMeeting(index, {
                        startTime: event.target.value,
                        endTime: addMinutesToTime(event.target.value, DEFAULT_MEETING_DURATION_MINUTES),
                      })
                    }
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm"
                  />
                  <span className="text-slate-400 dark:text-slate-500">—</span>
                  <input
                    type="time"
                    step={TIME_STEP_SECONDS}
                    value={meeting.endTime}
                    onChange={(event) =>
                      updateMeeting(index, { endTime: event.target.value })
                    }
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => removeMeeting(index)}
                    aria-label="이 수업 시간 삭제"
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
        <button
          type="button"
          onClick={addMeeting}
          className="mt-2 w-full rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-2 text-sm text-slate-400 dark:text-slate-500"
        >
          + 수업 시간 추가
        </button>
      )}
    </div>
  );
}
