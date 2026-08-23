"use client";

import { useEffect, useState } from "react";
import {
  applyTheme,
  loadStoredTheme,
  storeTheme,
  type ThemeChoice,
} from "@/lib/theme";

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "라이트" },
  { value: "dark", label: "다크" },
  { value: "system", label: "시스템" },
];

export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>("system");

  useEffect(() => {
    // localStorage는 서버에 없어서 마운트 후 클라이언트에서만 읽을 수 있다 — layout.tsx의
    // 인라인 스크립트가 이미 실제 화면 밝기는 정확히 적용해뒀으니, 여기서는 버튼 선택 표시만 맞춘다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChoice(loadStoredTheme());
  }, []);

  function handleChange(next: ThemeChoice) {
    setChoice(next);
    storeTheme(next);
    applyTheme(next);
  }

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-sm text-slate-400 dark:text-slate-500">화면 테마</p>
      <div className="mt-2 flex gap-2">
        {OPTIONS.map((option) => {
          const selected = option.value === choice;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => handleChange(option.value)}
              className={
                selected
                  ? "flex-1 rounded-xl bg-sky-500 py-2 text-sm font-bold text-white"
                  : "flex-1 rounded-xl border border-slate-200 py-2 text-sm font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400"
              }
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
