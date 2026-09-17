import type { PreferredWindow } from "@/lib/scheduling/placeStudyBlocks";
import { PlusIcon, XIcon } from "@/components/ui/icons";

// 1차 범위는 "요일 무관 공통 설정"만 지원 — 완전 커스텀 요일별 그리드는 다음 라운드.
// (아침/오후/저녁 같은 고정 구간 대신, 사용자가 직접 시작~종료 시각을 입력한다.)
const DEFAULT_NEW_WINDOW: PreferredWindow = { weekday: null, startTime: "09:00", endTime: "12:00" };

export function PreferredWindowsField({
  windows,
  onChange,
  dailyMaxMinutes,
  onDailyMaxMinutesChange,
}: {
  windows: PreferredWindow[];
  onChange: (next: PreferredWindow[]) => void;
  dailyMaxMinutes: string;
  onDailyMaxMinutesChange: (value: string) => void;
}) {
  function updateWindow(index: number, patch: Partial<PreferredWindow>) {
    onChange(windows.map((window, i) => (i === index ? { ...window, ...patch } : window)));
  }

  function removeWindow(index: number) {
    onChange(windows.filter((_, i) => i !== index));
  }

  function addWindow() {
    onChange([...windows, DEFAULT_NEW_WINDOW]);
  }

  return (
    <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-sm text-slate-400 dark:text-slate-500">선호 학습 시간대</p>

      {windows.length === 0 && (
        <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">등록된 시간대가 없어요</p>
      )}

      <div className="mt-2 flex flex-col gap-2">
        {windows.map((window, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              type="time"
              value={window.startTime}
              onChange={(event) => updateWindow(index, { startTime: event.target.value })}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm text-slate-900 dark:text-slate-50"
            />
            <span className="text-slate-400 dark:text-slate-500">—</span>
            <input
              type="time"
              value={window.endTime}
              onChange={(event) => updateWindow(index, { endTime: event.target.value })}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm text-slate-900 dark:text-slate-50"
            />
            <button
              type="button"
              onClick={() => removeWindow(index)}
              aria-label="이 시간대 삭제"
              className="shrink-0 text-slate-300 dark:text-slate-600"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addWindow}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-2 text-sm text-slate-400 dark:text-slate-500"
      >
        <PlusIcon className="h-4 w-4" />
        시간대 추가
      </button>

      <p className="mt-4 text-sm text-slate-400 dark:text-slate-500">하루 최대 학습 시간(분)</p>
      <input
        type="number"
        min={30}
        step={10}
        value={dailyMaxMinutes}
        onChange={(event) => onDailyMaxMinutesChange(event.target.value)}
        placeholder="예: 180"
        className="mt-2 w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-50"
      />
    </div>
  );
}
