import type { ReactNode } from "react";
import { ChevronLeftIcon } from "@/components/ui/icons";

export function UploadMethodCard({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-4 text-left"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400">
        {icon}
      </span>
      <span className="flex flex-1 flex-col">
        <span className="text-base font-bold text-slate-900 dark:text-slate-50">{title}</span>
        <span className="text-sm text-slate-500 dark:text-slate-400">{subtitle}</span>
      </span>
      <ChevronLeftIcon className="h-4 w-4 rotate-180 text-slate-300 dark:text-slate-600" />
    </button>
  );
}
