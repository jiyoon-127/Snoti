"use client";

import { useLayoutEffect, useRef } from "react";
import type { TutorialStep } from "@/lib/tutorial";

type Props = {
  step: TutorialStep;
  index: number;
  total: number;
  onNext: () => void;
  onPrevious: () => void;
  onSkip: () => void;
};

export function TutorialSpotlight({ step, index, total, onNext, onPrevious, onSkip }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const highlightRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    const target = document.querySelector<HTMLElement>(`[data-tutorial="${step.target}"]`);
    if (!target) {
      onNext();
      return;
    }
    target.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    let frame = 0;
    let needsFocus = true;

    function position() {
      const dialog = dialogRef.current;
      const highlight = highlightRef.current;
      const card = cardRef.current;
      if (!dialog || !highlight || !card || !target?.isConnected) return;
      const bounds = dialog.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      const margin = 16;
      const gap = 18;
      const top = Math.max(4, rect.top - bounds.top - 6);
      const left = Math.max(4, rect.left - bounds.left - 6);
      const bottom = Math.min(bounds.height - 4, rect.bottom - bounds.top + 6);
      const right = Math.min(bounds.width - 4, rect.right - bounds.left + 6);
      Object.assign(highlight.style, {
        top: `${top}px`, left: `${left}px`,
        width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, bottom - top)}px`,
      });

      card.style.width = `${Math.min(360, bounds.width - margin * 2)}px`;
      // 설명이 길거나 가로 모드여도 강조 영역과 겹치지 않도록 여유가 큰 쪽에 둔다.
      const above = top - gap - margin;
      const below = bounds.height - bottom - gap - margin;
      const placeBelow = below >= card.scrollHeight || below >= above;
      card.style.maxHeight = `${Math.max(80, placeBelow ? below : above)}px`;
      const cardHeight = card.getBoundingClientRect().height;
      const cardTop = placeBelow ? bottom + gap : top - gap - cardHeight;
      const cardLeft = Math.min(Math.max(margin, left + (right - left) / 2 - card.offsetWidth / 2), bounds.width - card.offsetWidth - margin);
      card.style.top = `${Math.max(margin, cardTop)}px`;
      card.style.left = `${cardLeft}px`;
      card.style.visibility = "visible";
      if (needsFocus) {
        nextRef.current?.focus({ preventScroll: true });
        needsFocus = false;
      }
    }

    function schedulePosition() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    }

    function resize() {
      target?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      schedulePosition();
    }

    schedulePosition();
    const observer = new ResizeObserver(schedulePosition);
    observer.observe(target);
    observer.observe(cardRef.current!);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", schedulePosition, true);
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", schedulePosition, true);
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, [step, onNext]);

  const isLast = index === total - 1;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tutorial-title"
      aria-describedby="tutorial-description"
      aria-modal="true"
      onClick={onNext}
      onCancel={(event) => { event.preventDefault(); onSkip(); }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([tabindex="-1"]):not(:disabled)');
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none touch-none overflow-hidden overscroll-none border-0 bg-transparent p-0 text-slate-900 outline-none backdrop:bg-transparent dark:text-slate-50"
    >
      {/* 원래 버튼의 실행은 막고, 밝게 남긴 부분을 눌러도 다음 설명으로 이동한다. */}
      <button
        ref={highlightRef}
        type="button"
        tabIndex={-1}
        aria-label={`${step.title} — 터치해서 다음 설명 보기`}
        className="absolute rounded-2xl border-2 border-sky-300 bg-transparent shadow-[0_0_0_9999px_rgba(2,6,23,0.72)] outline-none"
      />
      <div
        ref={cardRef}
        className="invisible absolute touch-pan-y overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs font-bold text-sky-600 dark:text-sky-400" aria-live="polite">
            Snoti 시작하기 · {index + 1} / {total}
          </p>
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onSkip(); }}
            className="min-h-10 px-1 text-xs font-semibold text-slate-500 dark:text-slate-400"
          >
            건너뛰기
          </button>
        </div>
        <div key={step.target} aria-live="polite" aria-atomic="true">
          <h2 id="tutorial-title" className="mt-2 text-lg font-bold">{step.title}</h2>
          <p id="tutorial-description" className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {step.description}
          </p>
        </div>
        <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">화면을 터치하면 {isLast ? "안내를 마쳐요" : "다음으로 넘어가요"}</p>
        <div className="mt-4 flex items-center gap-3">
          {index > 0 && (
            <button
              type="button"
              onClick={(event) => { event.stopPropagation(); onPrevious(); }}
              className="min-h-11 rounded-xl px-4 text-sm font-semibold text-slate-500 dark:text-slate-400"
            >
              이전
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            onClick={(event) => { event.stopPropagation(); onNext(); }}
            className="min-h-11 flex-1 rounded-xl bg-sky-500 px-4 py-3 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
          >
            {isLast ? "시작하기" : "다음"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
