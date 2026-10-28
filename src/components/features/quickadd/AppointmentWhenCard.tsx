"use client";

import { addDaysIso, todayDateOnly } from "@/lib/scheduling/format";

// "약속 생겼어"처럼 언제인지 말하지 않은 약속일 때 결과 카드 아래에서 되묻는다. 고른 값은 바로
// dueAt으로 돌려준다 — 시각을 모르면 23:59(빠른 입력 전체에서 쓰는 "시각 모름" 표시)로 둔다.
const UNKNOWN_TIME = "23:59";

const DATE_CHIPS = [
  { label: "오늘", offset: 0 },
  { label: "내일", offset: 1 },
  { label: "모레", offset: 2 },
];

const CHIP_BASE = "rounded-full px-4 py-2 text-sm font-semibold";
const CHIP_ON = `${CHIP_BASE} bg-violet-500 text-white`;
const CHIP_OFF = `${CHIP_BASE} bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`;

export function AppointmentWhenCard({
  dueAt,
  onChange,
}: {
  dueAt: string | null;
  onChange: (dueAt: string) => void;
}) {
  const date = dueAt?.slice(0, 10) ?? "";
  const rawTime = dueAt?.slice(11, 16) ?? "";
  const time = rawTime === UNKNOWN_TIME ? "" : rawTime;
  const today = todayDateOnly();
  const chipDates = DATE_CHIPS.map((chip) => ({ ...chip, date: addDaysIso(today, chip.offset) }));
  const isChipDate = chipDates.some((chip) => chip.date === date);

  function update(nextDate: string, nextTime: string) {
    if (!nextDate) return;
    onChange(`${nextDate}T${nextTime || UNKNOWN_TIME}:00+09:00`);
  }

  return (
    <div className="rounded-xl border border-violet-200 dark:border-violet-500/30 p-4">
      <p className="text-sm font-semibold text-violet-600 dark:text-violet-400">언제 약속이에요?</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {chipDates.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => update(chip.date, time)}
            className={date === chip.date ? CHIP_ON : CHIP_OFF}
          >
            {chip.label}
          </button>
        ))}
        <input
          type="date"
          value={date && !isChipDate ? date : ""}
          min={today}
          onChange={(event) => update(event.target.value, time)}
          aria-label="날짜 고르기"
          className={`rounded-full px-3 py-1.5 text-sm outline-none ${
            date && !isChipDate
              ? "bg-violet-500 text-white"
              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          }`}
        />
      </div>

      {date && (
        <>
          <p className="mt-4 text-sm font-semibold text-violet-600 dark:text-violet-400">
            몇 시예요? <span className="font-normal text-slate-400 dark:text-slate-500">(모르면 건너뛰기)</span>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="time"
              step={300}
              value={time}
              onChange={(event) => update(date, event.target.value)}
              aria-label="약속 시각"
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-base text-slate-900 dark:text-slate-50 outline-none focus:border-violet-400"
            />
            <button type="button" onClick={() => update(date, "")} className={time ? CHIP_OFF : CHIP_ON}>
              시간 모름 · 하루 종일
            </button>
          </div>
        </>
      )}
    </div>
  );
}
