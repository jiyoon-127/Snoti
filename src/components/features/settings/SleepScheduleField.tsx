import { studyWindowFromSleep, type SleepSchedule } from "@/lib/scheduling/placeStudyBlocks";
import { TimeSelect } from "@/components/ui/TimeSelect";

// 수면 시간 입력(작업 명세서 #26). 입력하면 AI 배치가 "기상 1시간 후 ~ 취침 1시간 전" 안에서만 빈 시간을 찾는다.
// "입력하기"를 누르면 미입력 때 가정하는 값(00:00~07:00)을 그대로 채워둔다 — 그대로 저장하면 배치도
// 미입력 때와 같은 08:00~23:00이 된다.
const DEFAULT_SLEEP: { bedtime: string; wakeTime: string } = { bedtime: "00:00", wakeTime: "07:00" };

function formatMinutes(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function SleepScheduleField({
  sleep,
  onChange,
}: {
  sleep: SleepSchedule;
  onChange: (next: SleepSchedule) => void;
}) {
  const isSet = sleep.bedtime !== null && sleep.wakeTime !== null;
  const [windowStart, windowEnd] = studyWindowFromSleep(sleep);

  return (
    // id: "수면 시간 알려주기" 안내 링크(/settings#sleep)가 이 칸으로 바로 내려오게.
    <div id="sleep" className="scroll-mt-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <p className="text-sm text-slate-400 dark:text-slate-500">수면 시간</p>

      {isSet ? (
        <>
          <div className="mt-2 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-600 dark:text-slate-300">잠드는 시간</span>
              <TimeSelect value={sleep.bedtime!} onChange={(bedtime) => onChange({ ...sleep, bedtime })} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-600 dark:text-slate-300">일어나는 시간</span>
              <TimeSelect value={sleep.wakeTime!} onChange={(wakeTime) => onChange({ ...sleep, wakeTime })} />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            AI가 {formatMinutes(windowStart)}~{formatMinutes(windowEnd)} 사이에만 공부 시간을 넣어요
          </p>
          <button
            type="button"
            onClick={() => onChange({ bedtime: null, wakeTime: null })}
            className="mt-2 text-xs font-semibold text-slate-400 dark:text-slate-500"
          >
            수면 시간 지우기
          </button>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-slate-400 dark:text-slate-500">
            입력하지 않으면 00:00~07:00으로 생각해요
          </p>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_SLEEP)}
            className="mt-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-semibold text-slate-600 dark:text-slate-300"
          >
            수면 시간 입력하기
          </button>
        </>
      )}
    </div>
  );
}
