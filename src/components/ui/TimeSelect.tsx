"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRightIcon } from "@/components/ui/icons";

// 네이티브 <input type="time">는 step을 5분으로 줘도, 사용자가 직접 숫자를 타이핑하거나
// 일부 브라우저의 시계 피커를 쓰면 1분 단위로 아무 값이나 입력/선택할 수 있다 — step은 화살표키
// 증감과 폼 검증에만 영향을 주고, 실제 선택 가능한 값을 막아주지 않는다. <select>로 바꿔도
// 네이티브 드롭다운은 화면 스크롤 영역 안에 끼여서 잘려 보이는 문제가 있었다(모바일에서 아래쪽
// 탭바에 겹쳐 잘림) — 그래서 직접 그리는 팝업 목록으로 바꿔서 항상 화면 안에, 안 잘리게 띄운다.
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTE_OPTIONS = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

const PANEL_MAX_HEIGHT = 240;
const PANEL_WIDTH = 72;
const VIEWPORT_MARGIN = 8;

function MiniDropdown({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: string;
  options: string[];
  onChange: (next: string) => void;
  ariaLabel: string;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<{ top: number; left: number; maxHeight: number } | null>(
    null
  );

  function openPanel() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const openUpward = spaceBelow < 120 && spaceAbove > spaceBelow;
    const maxHeight = Math.min(PANEL_MAX_HEIGHT, Math.max(120, openUpward ? spaceAbove : spaceBelow));
    const top = openUpward ? rect.top - maxHeight - 4 : rect.bottom + 4;
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, rect.left),
      window.innerWidth - PANEL_WIDTH - VIEWPORT_MARGIN
    );
    setPanelStyle({ top, left, maxHeight });
    setIsOpen(true);
  }

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setIsOpen(false);
    }
    // capture 단계라 팝업 목록 안쪽(overflow-y-auto)을 드래그해서 스크롤하는 것도 "scroll" 이벤트로
    // 잡힌다 — 팝업 내부 스크롤까지 "바깥에서 스크롤했다"로 오해해서 닫아버리면, 시(時) 목록을
    // 아래로 드래그해서 보려는 순간 팝업이 닫혀버린다. 이벤트가 팝업 안에서 난 것이면 무시한다.
    function handleScrollOrResize(event: Event) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      setIsOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        onClick={() => (isOpen ? setIsOpen(false) : openPanel())}
        className="flex items-center gap-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-900 dark:text-slate-50 outline-none"
      >
        {value}
        <ChevronRightIcon className="h-3 w-3 rotate-90 text-slate-400 dark:text-slate-500" />
      </button>

      {isOpen && panelStyle && (
        <div
          ref={panelRef}
          style={{ position: "fixed", top: panelStyle.top, left: panelStyle.left, maxHeight: panelStyle.maxHeight }}
          className="z-50 w-[72px] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-lg"
        >
          {options.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                onChange(option);
                setIsOpen(false);
              }}
              className={
                option === value
                  ? "block w-full px-3 py-2 text-center text-sm font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15"
                  : "block w-full px-3 py-2 text-center text-sm text-slate-700 dark:text-slate-200"
              }
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function TimeSelect({
  value,
  onChange,
  className,
}: {
  value: string; // "HH:mm"
  onChange: (next: string) => void;
  className?: string;
}) {
  const [hour, minute] = value.split(":");
  // 기존 값이 5분 단위가 아니면(예: AI가 강의계획서에서 뽑아온 "13:07") 그 값을 지우지 않도록
  // 선택지에 잠깐 끼워 넣는다 — 사용자가 다른 값을 고르는 순간부터는 5분 단위로만 움직인다.
  const minuteOptions = MINUTE_OPTIONS.includes(minute)
    ? MINUTE_OPTIONS
    : [...MINUTE_OPTIONS, minute].sort();

  return (
    <div className={`flex items-center gap-1 ${className ?? ""}`}>
      <MiniDropdown
        ariaLabel="시"
        value={hour}
        options={HOUR_OPTIONS}
        onChange={(next) => onChange(`${next}:${minute}`)}
      />
      <span className="text-slate-400 dark:text-slate-500">:</span>
      <MiniDropdown
        ariaLabel="분"
        value={minute}
        options={minuteOptions}
        onChange={(next) => onChange(`${hour}:${next}`)}
      />
    </div>
  );
}
