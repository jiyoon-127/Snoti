"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export type HomeCarouselPanel = {
  key: string;
  label: string;
  // 이 패널을 보고 있을 때 탭 줄 오른쪽에 보여줄 바로가기 버튼(예: 과제 모아보기).
  action?: ReactNode;
  content: ReactNode;
};

// 오늘의 일정 ↔ 다가오는 과제 ↔ 시험 준비처럼, 한 자리에서 옆으로 넘겨서 보는 패널 여러 개를 감싼다.
// 예전엔 아래 점만 있어서 넘기면 뭐가 나오는지 알 수 없었다 — 위에 "오늘 일정 | 과제 | 시험" 탭을 둬서
// 처음부터 보이게 하고, 누르거나 넘겨서 바꾼다. 패널이 하나뿐이면 탭 대신 제목만 보여준다.
export function HomeCarousel({ panels }: { panels: HomeCarouselPanel[] }) {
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

  if (panels.length === 0) return null;

  if (panels.length === 1) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2" data-tutorial="schedule">
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">{panels[0].label}</p>
          {panels[0].action}
        </div>
        {panels[0].content}
      </div>
    );
  }

  function handleScroll() {
    const el = containerRef.current;
    if (!el || el.clientWidth === 0) return;
    setActiveIndex(Math.min(panels.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
  }

  function goTo(index: number) {
    setActiveIndex(index);
    panelRefs.current[index]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2" data-tutorial="schedule">
        <div role="tablist" aria-label="홈에서 볼 내용" className="flex items-center gap-1">
          {panels.map((panel, index) => (
            <button
              key={panel.key}
              type="button"
              role="tab"
              aria-selected={index === activeIndex}
              onClick={() => goTo(index)}
              className={
                index === activeIndex
                  ? "rounded-full border border-sky-500 bg-sky-500 px-3 py-1.5 text-sm font-bold text-white"
                  : "rounded-full border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400"
              }
            >
              {panel.label}
            </button>
          ))}
        </div>
        {panels[activeIndex]?.action}
      </div>
      <div
        ref={containerRef}
        onScroll={handleScroll}
        style={activeHeight ? { height: activeHeight } : undefined}
        className="no-scrollbar flex items-start snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden scroll-smooth transition-[height] duration-200"
      >
        {panels.map((panel, index) => (
          <div
            key={panel.key}
            ref={(el) => {
              panelRefs.current[index] = el;
            }}
            role="tabpanel"
            aria-label={panel.label}
            className="w-full shrink-0 snap-start"
          >
            {panel.content}
          </div>
        ))}
      </div>
    </div>
  );
}
