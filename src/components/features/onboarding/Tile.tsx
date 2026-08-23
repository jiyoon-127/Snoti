import type { ReactNode } from "react";

// variant "filled"  — 2x2 그리드 안에서 아이콘이 위, 라벨이 아래 (STEP 02)
// variant "outline" — 아이콘이 왼쪽, 라벨이 오른쪽 (STEP 04)
export function Tile({
  icon,
  label,
  variant = "filled",
}: {
  icon: ReactNode;
  label: string;
  variant?: "filled" | "outline";
}) {
  if (variant === "outline") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-4">
        <span className="text-slate-400 dark:text-slate-500">{icon}</span>
        <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{label}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-sky-100 dark:bg-sky-500/15 p-5 text-sky-700 dark:text-sky-300">
      {icon}
      <span className="text-sm font-bold">{label}</span>
    </div>
  );
}
