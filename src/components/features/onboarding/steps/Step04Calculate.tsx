import { FlowArrow } from "@/components/features/onboarding/FlowArrow";
import { Tile } from "@/components/features/onboarding/Tile";
import {
  CalendarClockIcon,
  PieChartIcon,
  BookIcon,
  HourglassIcon,
} from "@/components/ui/icons";

export function Step04Calculate() {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Tile
          variant="outline"
          icon={<CalendarClockIcon className="h-5 w-5" />}
          label="시험일까지 남은 기간"
        />
        <Tile
          variant="outline"
          icon={<PieChartIcon className="h-5 w-5" />}
          label="평가 비율"
        />
        <Tile
          variant="outline"
          icon={<BookIcon className="h-5 w-5" />}
          label="시험 범위"
        />
        <Tile
          variant="outline"
          icon={<HourglassIcon className="h-5 w-5" />}
          label="예상 소요"
        />
      </div>

      <FlowArrow sparkles="single" />

      <div className="rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-5 text-center">
        <p className="text-xs font-bold text-sky-500 dark:text-sky-400">결과</p>
        <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-50">
          시험 전까지 필요한
          <br />
          학습량 자동 산출
        </p>
        <div className="mt-3 flex justify-center gap-1.5">
          <span className="h-2 w-8 rounded-full bg-sky-400" />
          <span className="h-2 w-8 rounded-full bg-sky-400" />
          <span className="h-2 w-8 rounded-full bg-sky-400" />
          <span className="h-2 w-8 rounded-full bg-sky-200 dark:bg-sky-500/20" />
          <span className="h-2 w-8 rounded-full bg-sky-200 dark:bg-sky-500/20" />
        </div>
      </div>
    </div>
  );
}
