"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// 오늘의 일정 ↔ 다가오는 과제 ↔ 시험 준비처럼, 한 자리에서 옆으로 넘겨서 보는 패널 여러 개를 감싼다.
// 패널이 하나뿐이면 그냥 그 패널만 보여주고 스와이프 UI는 아예 안 그린다.
export function HomeCarousel({ panels }: { panels: ReactNode[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  // 상자 높이를 지금 보고 있는 패널에 맞춘다 — 예전엔 가장 긴 패널 높이로 고정돼서, 짧은 패널
  // (예: 일정이 적은 날의 오늘의 일정) 아래가 휑하게 비어 보였다.
  const [activeHeight, setActiveHeight] = useState<number | null>(null);

  useEffect(() => {
    const panel = panelRefs.current[activeIndex];
    if (!panel) return;
    const observer = new ResizeObserver(() => setActiveHeight(panel.offsetHeight));
    observer.observe(panel);
    return () => observer.disconnect();
  }, [activeIndex, panels.length]);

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
        style={activeHeight ? { height: activeHeight } : undefined}
        className="no-scrollbar flex items-start snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden scroll-smooth transition-[height] duration-200"
      >
        {panels.map((panel, index) => (
          <div
            key={index}
            ref={(el) => {
              panelRefs.current[index] = el;
            }}
            className="w-full shrink-0 snap-start"
          >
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
