import type { PreferredWindow } from "@/lib/scheduling/placeStudyBlocks";
import { PlusIcon, XIcon } from "@/components/ui/icons";
import { TimeSelect } from "@/components/ui/TimeSelect";

// 1차 범위는 "요일 무관 공통 설정"만 지원 — 완전 커스텀 요일별 그리드는 다음 라운드.
// (아침/오후/저녁 같은 고정 구간 대신, 사용자가 직접 시작~종료 시각을 입력한다.)
const DEFAULT_NEW_WINDOW: PreferredWindow = { weekday: null, startTime: "09:00", endTime: "12:00" };

// 학습 강도 상/중/하 = 하루 최대 학습 시간. "중"은 아무것도 안 정했을 때의 기본값(profile.ts의 3시간)과 같다.
// 중 3시간은 대학생 하루 평균 학습 시간(통계청 2024 생활시간조사, 수업 포함 3시간 11분)과 비슷하게,
// 상은 고도로 집중하는 공부가 하루 약 4시간이 한계라는 해석(Ericsson 외, 1993)에 시험 기간 여유를 더해
// 4.5시간으로 잡았다. 정확한 값을 정해 준 연구는 없어서, 파일럿의 실제 주간 공부 시간으로 다시 본다.
const DEFAULT_INTENSITY_MINUTES = 180;
const INTENSITY_OPTIONS = [
  { label: "하", description: "하루 1.5시간", minutes: 90 },
  { label: "중", description: "하루 3시간", minutes: DEFAULT_INTENSITY_MINUTES },
  { label: "상", description: "하루 4.5시간", minutes: 270 },
];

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
            <TimeSelect
              value={window.startTime}
              onChange={(next) => updateWindow(index, { startTime: next })}
            />
            <span className="text-slate-400 dark:text-slate-500">—</span>
            <TimeSelect
              value={window.endTime}
              onChange={(next) => updateWindow(index, { endTime: next })}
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

      {/* 학습 강도(기획안 5-c) — 하루 최대 학습 시간을 숫자로 치는 대신 버튼 한 번으로 고른다.
          비워두면 "중"(3시간)과 같다. 다른 값이 필요하면 아래 칸에 직접 입력한다. */}
      <p className="mt-4 text-sm text-slate-400 dark:text-slate-500">학습 강도</p>
      <div className="mt-2 flex gap-2">
        {INTENSITY_OPTIONS.map((option) => {
          const selected =
            dailyMaxMinutes === String(option.minutes) ||
            (dailyMaxMinutes.trim() === "" && option.minutes === DEFAULT_INTENSITY_MINUTES);
          return (
            <button
              key={option.label}
              type="button"
              onClick={() => onDailyMaxMinutesChange(String(option.minutes))}
              className={
                selected
                  ? "flex-1 rounded-xl border border-sky-400 bg-sky-50 py-2 text-sm font-bold text-sky-600 dark:bg-sky-500/10 dark:text-sky-400"
                  : "flex-1 rounded-xl border border-slate-200 py-2 text-sm font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400"
              }
            >
              {option.label}
              <span className="block text-xs font-normal">{option.description}</span>
            </button>
          );
        })}
      </div>

      <p className="mt-4 text-sm text-slate-400 dark:text-slate-500">하루 최대 학습 시간(분) · 직접 입력</p>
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
