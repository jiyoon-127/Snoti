"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  GraduationCapIcon,
  HomeIcon,
  SparkleIcon,
  UsersIcon,
} from "@/components/ui/icons";
import type { ComponentType, SVGProps } from "react";

type Tab = {
  key: string;
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  isActive: (pathname: string) => boolean;
};

const TABS: Tab[] = [
  {
    key: "friends",
    label: "친구",
    href: "/friends",
    icon: UsersIcon,
    isActive: (p) => p.startsWith("/friends"),
  },
  {
    key: "home",
    label: "홈",
    href: "/home",
    icon: HomeIcon,
    isActive: (p) => p.startsWith("/home") || p.startsWith("/focus"),
  },
  {
    key: "semester",
    label: "학기",
    href: "/semester",
    icon: GraduationCapIcon,
    isActive: (p) => p.startsWith("/semester"),
  },
  {
    key: "ai",
    label: "추가",
    href: "/ai",
    icon: SparkleIcon,
    isActive: (p) => p.startsWith("/ai") || p.startsWith("/exam"),
  },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="flex items-center justify-around border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-2">
      {TABS.map((tab) => {
        const active = tab.isActive(pathname);
        const Icon = tab.icon;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={`flex flex-col items-center gap-1 px-4 py-1.5 ${
              active ? "text-sky-500 dark:text-sky-400" : "text-slate-400 dark:text-slate-500"
            }`}
          >
            <Icon className="h-6 w-6" />
            <span className={`text-xs ${active ? "font-bold" : ""}`}>
              {tab.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
