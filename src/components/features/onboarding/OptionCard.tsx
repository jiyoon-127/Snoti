import type { ReactNode } from "react";

export function OptionCard({
  icon,
  title,
  subtitle,
  selected = false,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  selected?: boolean;
}) {
  return (
    <div
      className={
        selected
          ? "flex items-center gap-4 rounded-2xl bg-sky-500 p-4 shadow-lg shadow-sky-500/25"
          : "flex items-center gap-4 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-4"
      }
    >
      <span
        className={
          selected
            ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white dark:bg-slate-900/20 text-white"
            : "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400"
        }
      >
        {icon}
      </span>
      <span className="flex flex-col">
        <span
          className={
            selected
              ? "text-base font-bold text-white"
              : "text-base font-bold text-slate-900 dark:text-slate-50"
          }
        >
          {title}
        </span>
        <span
          className={
            selected ? "text-sm text-white/80" : "text-sm text-slate-500 dark:text-slate-400"
          }
        >
          {subtitle}
        </span>
      </span>
    </div>
  );
}
