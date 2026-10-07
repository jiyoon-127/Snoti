"use client";

import { useRef, useState, type ReactNode } from "react";

// 다가오는 과제 ↔ 시험 준비처럼, 한 자리에서 옆으로 넘겨서 보는 패널 여러 개를 감싼다.
// 패널이 하나뿐이면(=시험 기간이 아니면) 그냥 그 패널만 보여주고 스와이프 UI는 아예 안 그린다.
export function HomeCarousel({ panels }: { panels: ReactNode[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  if (panels.length <= 1) {
    return <>{panels[0] ?? null}</>;
  }

  function handleScroll() {
    const el = containerRef.current;
    if (!el || el.clientWidth === 0) return;
    setActiveIndex(Math.round(el.scrollLeft / el.clientWidth));
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth"
      >
        {panels.map((panel, index) => (
          <div key={index} className="w-full shrink-0 snap-start">
            {panel}
          </div>
        ))}
      </div>
      <div className="flex justify-center gap-1.5">
        {panels.map((_, index) => (
          <span
            key={index}
            className={
              index === activeIndex
                ? "h-1.5 w-4 rounded-full bg-sky-500 transition-all"
                : "h-1.5 w-1.5 rounded-full bg-slate-200 dark:bg-slate-700 transition-all"
            }
          />
        ))}
      </div>
    </div>
  );
}
