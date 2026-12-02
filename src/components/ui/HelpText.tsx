"use client";

import { useState } from "react";
import { HelpCircleIcon } from "@/components/ui/icons";

// 짧은 설명 한 줄 + (필요하면) 물음표 버튼. 설명이 길어서 화면이 구구절절해진다는 피드백으로,
// 한두 줄만 보여주고 자세한 내용은 물음표를 누르면 아래에 펼쳐 보이게 했다.
export function HelpText({
  text,
  more,
  size = "sm",
  className = "mt-1",
  textClassName = "text-slate-500 dark:text-slate-400",
}: {
  text: React.ReactNode;
  more?: React.ReactNode;
  size?: "sm" | "xs";
  className?: string;
  // 색 있는 안내 상자 안에서 쓸 때 글자 색·굵기를 상자에 맞춘다.
  textClassName?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className={className}>
      <p className={`${size === "sm" ? "text-sm" : "text-xs"} ${textClassName}`}>
        {text}
        {more && (
          <button
            type="button"
            onClick={() => setIsOpen((current) => !current)}
            aria-label="자세히 보기"
            aria-expanded={isOpen}
            className="ml-1 inline-flex align-text-bottom opacity-50"
          >
            <HelpCircleIcon className={size === "sm" ? "h-4 w-4" : "h-3.5 w-3.5"} />
          </button>
        )}
      </p>
      {more && isOpen && (
        <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          {more}
        </p>
      )}
    </div>
  );
}
