"use client";

import { useRouter } from "next/navigation";
import type { ComponentType, SVGProps } from "react";

export function ReportEntryCard({
  icon: Icon,
  title,
  subtitle,
  href,
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  subtitle: string;
  href: string;
}) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => router.push(href)}
      className="flex w-full items-center gap-4 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4 text-left"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-500/15 text-sky-500 dark:text-sky-400">
        <Icon className="h-5 w-5" />
      </span>
      <span className="flex-1">
        <span className="block text-base font-bold text-slate-900 dark:text-slate-50">{title}</span>
        <span className="block text-sm text-slate-500 dark:text-slate-400">{subtitle}</span>
      </span>
      <span className="shrink-0 text-slate-300 dark:text-slate-600">→</span>
    </button>
  );
}
