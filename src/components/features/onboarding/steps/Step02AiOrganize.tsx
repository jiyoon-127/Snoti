import { FlowArrow } from "@/components/features/onboarding/FlowArrow";
import { Tile } from "@/components/features/onboarding/Tile";
import {
  BookIcon,
  CalendarIcon,
  ClipboardIcon,
  PieChartIcon,
} from "@/components/ui/icons";

export function Step02AiOrganize() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-center">
        <div className="relative rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-sky-500 px-3 py-1 text-xs font-bold text-white">
            강의계획서
          </span>
          <div className="mt-2 flex w-40 flex-col gap-1.5">
            <span className="h-2 w-3/4 rounded-full bg-slate-100 dark:bg-slate-800" />
            <span className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
            <span className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
            <span className="h-2 w-2/3 rounded-full bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
      </div>

      <FlowArrow sparkles="double" />

      <div className="grid grid-cols-2 gap-3">
        <Tile icon={<BookIcon className="h-6 w-6" />} label="과목명" />
        <Tile icon={<CalendarIcon className="h-6 w-6" />} label="시험 일정" />
        <Tile icon={<ClipboardIcon className="h-6 w-6" />} label="과제" />
        <Tile icon={<PieChartIcon className="h-6 w-6" />} label="평가 비율" />
      </div>
    </div>
  );
}
