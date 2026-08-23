import { CalendarStarIcon } from "@/components/ui/icons/CalendarStarIcon";
import { SparkleIcon } from "@/components/ui/icons/SparkleIcon";

export function AppMark() {
  return (
    <div className="relative">
      <div className="flex h-28 w-28 items-center justify-center rounded-[28px] bg-gradient-to-br from-sky-400 to-blue-600 shadow-lg shadow-sky-900/15">
        <CalendarStarIcon className="h-12 w-12 text-white" />
      </div>
      <span className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white dark:bg-slate-900 shadow-md shadow-sky-900/10">
        <SparkleIcon className="h-4 w-4 text-sky-400" />
      </span>
    </div>
  );
}
